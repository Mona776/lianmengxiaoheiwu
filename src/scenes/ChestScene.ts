import { AssetLoader } from '../engine/AssetLoader'
import { GameProgress } from '../engine/GameProgress'
import { MouseInput } from '../engine/InputManager'
import type { Pt } from '../types'
import { ITEM } from '../data/progressKeys'

// 宝石摩斯密码
const MORSE_TARGETS: Record<number, string[]> = {
  1: ['·', '—', '—', '·'],   // P
  2: ['·', '—', '—', '—'],   // J
  3: ['·', '·', '·', '—'],   // V
}
const SHORT_MS = 280

const CORNERS = ['tl','tr','br','bl'] as const
const HANDLE_R = 7

function ptDist(ax:number,ay:number,bx:number,by:number){return Math.sqrt((ax-bx)**2+(ay-by)**2)}
function cross(a:Pt,b:Pt,px:number,py:number){return(b.x-a.x)*(py-a.y)-(b.y-a.y)*(px-a.x)}
function pointInQuad(px:number,py:number,a:Pt,b:Pt,c:Pt,d:Pt){
  const s=[cross(a,b,px,py),cross(b,c,px,py),cross(c,d,px,py),cross(d,a,px,py)]
  return s.every(v=>v>=0)||s.every(v=>v<=0)
}

// 宝石热区（四边形，画布绝对坐标）
interface GemQuad {
  id: number
  tl: Pt; tr: Pt; br: Pt; bl: Pt
  // 摩斯
  inputSeq:    string[]
  solved:      boolean
  // 视觉
  glowT:       number
  solvedGlow:  number
  solvedPulse: number
  flashT:      number
}

export class ChestScene {
  private pulseT      = 0
  private hoveringBack = false

  private readonly CLOSE_SRC = '/assets/sprites/chest_closeup.png'
  private readonly OPEN_SRC  = '/assets/sprites/chest_open.png'
  private readonly EMPTY_SRC = '/assets/sprites/chest_empty.png'

  // 箱子状态：closed → opened(with card) → empty(card taken)
  private chestState: 'closed' | 'opened' | 'empty' = 'closed'
  private openFlash  = 0
  // 获得员工卡 toast
  private toastAlpha = 0
  private toastPhase: 'hidden'|'in'|'visible'|'out' = 'hidden'
  private toastT     = 0
  // STAFF 卡热区（相对于打开箱子图的区域，初始估算后可调）
  private staffCard = {
    tl:{x:520,y:320}, tr:{x:780,y:280}, br:{x:800,y:420}, bl:{x:540,y:460}
  }
  private hoveringCard = false

  // 三颗宝石热区（Dev Mode 调整后的最终坐标）
  gems: GemQuad[] = [
    { id:1, tl:{x:616,y:278}, tr:{x:665,y:291}, br:{x:644,y:324}, bl:{x:600,y:318},
      inputSeq:[], solved:false, glowT:0, solvedGlow:0, solvedPulse:0, flashT:0 },
    { id:2, tl:{x:572,y:358}, tr:{x:615,y:370}, br:{x:598,y:405}, bl:{x:555,y:392},
      inputSeq:[], solved:false, glowT:0, solvedGlow:0, solvedPulse:0, flashT:0 },
    { id:3, tl:{x:700,y:327}, tr:{x:749,y:333}, br:{x:734,y:370}, bl:{x:690,y:359},
      inputSeq:[], solved:false, glowT:0, solvedGlow:0, solvedPulse:0, flashT:0 },
  ]

  // 按压追踪
  private pressStart: Record<number, number> = {}

  // Dev 模式
  devMode = false
  private devSelGem:    GemQuad | null = null
  private devSelCorner: 'tl'|'tr'|'br'|'bl' | null = null
  private devDragging   = false
  private devDragOffX   = 0; private devDragOffY = 0
  private devCornerStartX = 0; private devCornerStartY = 0
  private devCornerOrigX  = 0; private devCornerOrigY  = 0

  // Audio
  private audioCtx: AudioContext | null = null
  private oscNodes: Record<number, {osc:OscillatorNode;gain:GainNode}> = {}

  private readonly ARROW_X = 1210
  private readonly ARROW_Y = 360

  constructor(private loader: AssetLoader, private progress: GameProgress) {}

  // ── 更新 ──────────────────────────────────────────────────────────
  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    this.hoveringBack = this.isArrowHit(mx, my)
    for (const g of this.gems) {
      const isDown = g.id in this.pressStart
      g.glowT = isDown ? Math.min(g.glowT+dt*5,1) : Math.max(g.glowT-dt*4,0)
      if (g.solved) { g.solvedGlow=Math.min(g.solvedGlow+dt*3,1); g.solvedPulse+=dt*2.2 }
      if (g.flashT>0) g.flashT=Math.max(g.flashT-dt*4,0)
    }
    if (this.openFlash>0) this.openFlash=Math.max(this.openFlash-dt*1.5,0)

    // toast 状态机
    if (this.toastPhase==='in') {
      this.toastT+=dt; this.toastAlpha=Math.min(this.toastT/0.4,1)
      if (this.toastT>=0.4){this.toastPhase='visible';this.toastT=0}
    } else if (this.toastPhase==='visible') {
      this.toastT+=dt; this.toastAlpha=1
      if (this.toastT>=2.0){this.toastPhase='out';this.toastT=0}
    } else if (this.toastPhase==='out') {
      this.toastT+=dt; this.toastAlpha=Math.max(1-this.toastT/0.5,0)
      if (this.toastT>=0.5){this.toastPhase='hidden';this.toastAlpha=0}
    }

    // STAFF 卡 hover（仅 opened 状态）
    this.hoveringCard = this.chestState==='opened'
      && pointInQuad(mx,my, this.staffCard.tl,this.staffCard.tr,this.staffCard.br,this.staffCard.bl)
  }

  // ── 按下 ──────────────────────────────────────────────────────────
  handleMouseDown(x: number, y: number) {
    if (this.devMode) return
    // 点击 STAFF 卡
    if (this.chestState==='opened' &&
        pointInQuad(x,y,this.staffCard.tl,this.staffCard.tr,this.staffCard.br,this.staffCard.bl)) {
      this.chestState = 'empty'
      this.progress.set(ITEM.STAFF_CARD, ITEM.CHEST_OPENED)
      this.toastPhase='in'; this.toastT=0; this.toastAlpha=0
      return
    }
    const g = this.hitGem(x, y)
    if (!g || g.solved) return
    this.pressStart[g.id] = performance.now()
    this.startSound(g.id)
  }

  // ── 抬起 ──────────────────────────────────────────────────────────
  handleMouseUp(x: number, y: number) {
    if (this.devMode) return
    for (const g of this.gems) {
      if (!(g.id in this.pressStart) || g.solved) continue
      const dur   = performance.now() - this.pressStart[g.id]
      const isLong = dur >= SHORT_MS
      const sym    = isLong ? '—' : '·'
      this.stopSound(g.id, isLong)
      delete this.pressStart[g.id]

      g.inputSeq.push(sym)
      const N = MORSE_TARGETS[g.id].length
      if (g.inputSeq.length > N * 4) g.inputSeq = g.inputSeq.slice(-N * 3)

      const last = g.inputSeq.slice(-N)
      if (last.join('') === MORSE_TARGETS[g.id].join('')) {
        g.solved = true; g.flashT = 1
        if (this.gems.every(gg=>gg.solved)) {
          setTimeout(() => { this.chestState='opened'; this.openFlash=1 }, 800)
        }
      }
    }
  }

  handleClick(x: number, y: number): string | null {
    if (this.isArrowHit(x, y)) return 'go-counter'
    return null
  }

  isHoverable(x: number, y: number): boolean {
    if (this.isArrowHit(x, y)) return true
    if (this.chestState==='opened' &&
        pointInQuad(x,y,this.staffCard.tl,this.staffCard.tr,this.staffCard.br,this.staffCard.bl)) return true
    return this.chestState==='closed' && !this.devMode && this.hitGem(x,y) !== null
  }

  // ── Dev Mouse ─────────────────────────────────────────────────────
  handleDevMouse(e: MouseInput) {
    if (!this.devMode) return

    if (e.type === 'down') {
      this.devDragging = false; this.devSelCorner = null
      if (this.devSelGem) {
        // 检查角点
        for (const c of CORNERS) {
          const pt = this.devSelGem[c]
          if (ptDist(e.x,e.y,pt.x,pt.y) <= HANDLE_R+4) {
            this.devSelCorner = c; this.devDragging = true
            this.devCornerStartX=e.x; this.devCornerStartY=e.y
            this.devCornerOrigX=pt.x; this.devCornerOrigY=pt.y; return
          }
        }
        // 整体拖动
        const g = this.devSelGem
        if (pointInQuad(e.x,e.y,g.tl,g.tr,g.br,g.bl)) {
          this.devSelCorner=null; this.devDragging=true
          this.devDragOffX=e.x; this.devDragOffY=e.y; return
        }
      }
      // 点选
      const hit = this.gems.find(g=>pointInQuad(e.x,e.y,g.tl,g.tr,g.br,g.bl))??null
      this.devSelGem=hit
      if (hit) { this.devDragging=true; this.devDragOffX=e.x; this.devDragOffY=e.y }
    }

    if (e.type==='move' && this.devDragging && this.devSelGem) {
      const g = this.devSelGem
      if (this.devSelCorner) {
        const dx=Math.round(e.x-this.devCornerStartX), dy=Math.round(e.y-this.devCornerStartY)
        g[this.devSelCorner]={x:this.devCornerOrigX+dx,y:this.devCornerOrigY+dy}
      } else {
        const dx=Math.round(e.x-this.devDragOffX), dy=Math.round(e.y-this.devDragOffY)
        this.devDragOffX=e.x; this.devDragOffY=e.y
        for (const c of CORNERS) g[c]={x:g[c].x+dx,y:g[c].y+dy}
      }
    }

    if (e.type==='up') {
      this.devDragging=false
      if (this.devSelGem) this.logGem(this.devSelGem)
    }
  }

  handleDevKey(key: string) {
    if (!this.devMode) return
    if (key==='p'||key==='P') this.printAll()
    if (!this.devSelGem) return
    const g = this.devSelGem
    const targets = this.devSelCorner ? [this.devSelCorner] : CORNERS
    const dx=key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
    const dy=key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
    if (dx||dy) for (const c of targets) g[c]={x:g[c].x+dx,y:g[c].y+dy}
  }

  // ── 渲染 ──────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.fillStyle='#0a0805'; ctx.fillRect(0,0,W,H)
    const bgGrad=ctx.createRadialGradient(W/2,H*0.65,0,W/2,H*0.65,W*0.5)
    bgGrad.addColorStop(0,'rgba(90,50,8,0.5)'); bgGrad.addColorStop(1,'rgba(0,0,0,0)')
    ctx.fillStyle=bgGrad; ctx.fillRect(0,0,W,H)

    const src = this.chestState==='closed' ? this.CLOSE_SRC
              : this.chestState==='opened'  ? this.OPEN_SRC : this.EMPTY_SRC
    const img = this.loader.get(src)

    if (img) {
      const maxW=680,maxH=520
      const scale=Math.min(maxW/img.naturalWidth,maxH/img.naturalHeight)
      const dw=img.naturalWidth*scale, dh=img.naturalHeight*scale
      const dx=(W-dw)/2, dy=(H-dh)/2+20

      if (this.chestState==='closed') this.renderGemGlows(ctx)

      ctx.save(); ctx.globalAlpha=0.4; ctx.filter='blur(18px)'
      ctx.drawImage(img,dx+16,dy+22,dw,dh)
      ctx.filter='none'; ctx.globalAlpha=1; ctx.restore()

      ctx.drawImage(img,dx,dy,dw,dh)

      if (this.chestState==='closed') this.renderGemCores(ctx)

      // STAFF 卡 hover 高亮
      if (this.chestState==='opened' && this.hoveringCard) {
        const sc = this.staffCard
        ctx.save()
        ctx.strokeStyle='rgba(255,220,60,0.7)'; ctx.lineWidth=3
        ctx.setLineDash([6,4])
        ctx.beginPath(); ctx.moveTo(sc.tl.x,sc.tl.y); ctx.lineTo(sc.tr.x,sc.tr.y)
        ctx.lineTo(sc.br.x,sc.br.y); ctx.lineTo(sc.bl.x,sc.bl.y); ctx.closePath(); ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle='rgba(255,220,60,0.08)'
        ctx.beginPath(); ctx.moveTo(sc.tl.x,sc.tl.y); ctx.lineTo(sc.tr.x,sc.tr.y)
        ctx.lineTo(sc.br.x,sc.br.y); ctx.lineTo(sc.bl.x,sc.bl.y); ctx.closePath(); ctx.fill()
        ctx.restore()
      }
    }

    if (this.openFlash>0) {
      ctx.fillStyle=`rgba(255,240,180,${this.openFlash*0.7})`; ctx.fillRect(0,0,W,H)
    }

    // 获得员工卡 toast
    if (this.toastAlpha>0) {
      const bw=340,bh=52
      ctx.save(); ctx.globalAlpha=this.toastAlpha
      ctx.fillStyle='rgba(10,5,2,0.92)'; ctx.fillRect((W-bw)/2,(H-bh)/2-60,bw,bh)
      ctx.strokeStyle='#c8a95a'; ctx.lineWidth=2; ctx.strokeRect((W-bw)/2,(H-bh)/2-60,bw,bh)
      ctx.fillStyle='#ffd700'; ctx.font='bold 16px monospace'
      ctx.textAlign='center'; ctx.textBaseline='middle'
      ctx.fillText('✓ 已获得员工卡',W/2,(H-bh)/2-60+bh/2)
      ctx.restore()
    }

    // 摩斯进度星标
    const solvedCount=this.gems.filter(g=>g.solved).length
    if (solvedCount>0&&this.chestState==='closed') {
      ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(W/2-44,H-52,88,24)
      ctx.fillStyle='#ffd700'; ctx.font='16px monospace'
      ctx.textAlign='center'; ctx.textBaseline='middle'
      ctx.fillText('★'.repeat(solvedCount)+'☆'.repeat(3-solvedCount),W/2,H-40)
    }

    // Dev Mode：STAFF 卡热区（opened 状态下也可见）
    if (this.devMode && this.chestState==='opened') {
      const sc=this.staffCard
      ctx.strokeStyle='#ffcc33'; ctx.lineWidth=1.5; ctx.setLineDash([4,3])
      ctx.beginPath(); ctx.moveTo(sc.tl.x,sc.tl.y); ctx.lineTo(sc.tr.x,sc.tr.y)
      ctx.lineTo(sc.br.x,sc.br.y); ctx.lineTo(sc.bl.x,sc.bl.y); ctx.closePath(); ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle='#ffcc33'; ctx.font='10px monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'
      const cx=(sc.tl.x+sc.tr.x+sc.br.x+sc.bl.x)/4, cy=(sc.tl.y+sc.tr.y+sc.br.y+sc.bl.y)/4
      ctx.fillText('STAFF卡点击区',cx,cy)
    }
    if (this.devMode) this.renderDevOverlay(ctx,W,H)

    this.renderReturnArrow(ctx)
    ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(0,H-22,280,22)
    ctx.fillStyle='#888'; ctx.font='11px monospace'; ctx.textAlign='left'; ctx.textBaseline='alphabetic'
    ctx.fillText(this.chestState!=='closed'?'ESC 返回':'ESC / 点击箭头 返回营业台',8,H-6)
  }

  // ── Dev 覆盖层 ────────────────────────────────────────────────────
  private renderDevOverlay(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.fillStyle='rgba(0,0,0,0.85)'; ctx.fillRect(0,0,W,26)
    ctx.font='bold 12px monospace'; ctx.textAlign='left'
    ctx.fillStyle='#ff4444'; ctx.fillText('◆ DEV [箱子·宝石热区]',8,17)
    ctx.fillStyle='#444'; ctx.fillText('拖四角调热区形状 · ↑↓←→微调 · P输出坐标',230,17)

    for (const g of this.gems) {
      const sel = this.devSelGem?.id===g.id
      ctx.beginPath()
      ctx.moveTo(g.tl.x,g.tl.y); ctx.lineTo(g.tr.x,g.tr.y)
      ctx.lineTo(g.br.x,g.br.y); ctx.lineTo(g.bl.x,g.bl.y); ctx.closePath()
      ctx.strokeStyle=sel?'#ff88ff':'rgba(0,200,255,0.5)'
      ctx.lineWidth=sel?2:1; ctx.setLineDash(sel?[]:[4,3]); ctx.stroke(); ctx.setLineDash([])
      // 宝石编号
      const cx=(g.tl.x+g.tr.x+g.br.x+g.bl.x)/4, cy=(g.tl.y+g.tr.y+g.br.y+g.bl.y)/4
      ctx.fillStyle=sel?'#ff88ff':'rgba(0,200,255,0.8)'; ctx.font='bold 11px monospace'
      ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(`宝石${g.id}`,cx,cy)
      // 角点手柄
      if (sel) {
        for (const c of CORNERS) {
          const pt=g[c], isSelC=this.devSelCorner===c
          ctx.beginPath(); ctx.arc(pt.x,pt.y,HANDLE_R,0,Math.PI*2)
          ctx.fillStyle=isSelC?'#ffff00':'#ff88ff'; ctx.fill()
          ctx.strokeStyle='#330022'; ctx.lineWidth=1.5; ctx.stroke()
        }
      }
    }

    ctx.fillStyle='rgba(0,0,0,0.9)'; ctx.fillRect(0,H-28,W,28)
    ctx.font='11px monospace'; ctx.textAlign='left'; ctx.textBaseline='alphabetic'
    if (this.devSelGem) {
      const c=this.devSelCorner, g=this.devSelGem
      ctx.fillStyle='#ff88ff'
      if (c) ctx.fillText(`[宝石${g.id}] 角:${c.toUpperCase()} (${g[c].x},${g[c].y}) ↑↓←→微调`,8,H-9)
      else ctx.fillText(`[宝石${g.id}] 拖内部整体移 · 拖角点调形 · P输出`,8,H-9)
    } else {
      ctx.fillStyle='#555'; ctx.fillText('点击热区选中 · D退出 · P输出所有坐标',8,H-9)
    }
  }

  // ── 宝石发光 ─────────────────────────────────────────────────────
  private gemCenter(g: GemQuad): Pt {
    return { x:(g.tl.x+g.tr.x+g.br.x+g.bl.x)/4, y:(g.tl.y+g.tr.y+g.br.y+g.bl.y)/4 }
  }
  private gemRadius(g: GemQuad): number {
    const c=this.gemCenter(g)
    return Math.max(ptDist(c.x,c.y,g.tl.x,g.tl.y),ptDist(c.x,c.y,g.br.x,g.br.y))
  }

  private renderGemGlows(ctx: CanvasRenderingContext2D) {
    for (const g of this.gems) {
      const alpha=g.solved?0.7+0.2*Math.sin(g.solvedPulse):g.glowT*0.6
      if (alpha<0.01) continue
      const isDown=g.id in this.pressStart
      const dur=isDown?performance.now()-this.pressStart[g.id]:0
      const isLong=dur>=SHORT_MS
      const col=g.solved?'255,200,80':isLong?'180,120,255':'220,180,255'
      const pulsate=isDown?1+0.12*Math.sin(this.pulseT*8):1
      const c=this.gemCenter(g), r=this.gemRadius(g)
      const grd=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,r*5*pulsate)
      grd.addColorStop(0,`rgba(${col},${alpha*0.65})`)
      grd.addColorStop(0.5,`rgba(${col},${alpha*0.2})`)
      grd.addColorStop(1,`rgba(${col},0)`)
      ctx.fillStyle=grd; ctx.beginPath(); ctx.arc(c.x,c.y,r*5*pulsate,0,Math.PI*2); ctx.fill()
    }
  }

  private renderGemCores(ctx: CanvasRenderingContext2D) {
    for (const g of this.gems) {
      const c=this.gemCenter(g), r=this.gemRadius(g)
      const isDown=g.id in this.pressStart
      const dur=isDown?performance.now()-this.pressStart[g.id]:0
      const isLong=dur>=SHORT_MS

      if (g.solved) {
        const a=g.solvedGlow*(0.8+0.2*Math.sin(g.solvedPulse))
        ctx.save()
        ctx.shadowColor='#ffd700'; ctx.shadowBlur=24*a
        const grd=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,r*1.5)
        grd.addColorStop(0,`rgba(255,255,200,${a})`); grd.addColorStop(0.5,`rgba(255,200,60,${a*0.7})`); grd.addColorStop(1,'rgba(200,150,0,0)')
        ctx.fillStyle=grd; ctx.beginPath(); ctx.arc(c.x,c.y,r*1.5,0,Math.PI*2); ctx.fill()
        ctx.restore()
        if (g.flashT>0) {
          ctx.save(); ctx.globalAlpha=g.flashT; ctx.fillStyle='#ffffff'
          ctx.shadowColor='#ffd700'; ctx.shadowBlur=40
          ctx.beginPath(); ctx.arc(c.x,c.y,r*2.5,0,Math.PI*2); ctx.fill(); ctx.restore()
        }
        continue
      }
      const alpha=g.glowT; if (alpha<0.01) continue
      const pulsate=isDown?1+0.18*Math.sin(this.pulseT*8):1
      ctx.save()
      ctx.shadowColor=isLong?'#cc88ff':'#ddaaff'; ctx.shadowBlur=26*pulsate; ctx.globalAlpha=alpha*0.9
      const inner=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,r*1.4*pulsate)
      inner.addColorStop(0,`rgba(255,255,255,${alpha})`); inner.addColorStop(0.5,`rgba(200,160,255,${alpha*0.7})`); inner.addColorStop(1,'rgba(140,80,255,0)')
      ctx.fillStyle=inner; ctx.beginPath(); ctx.arc(c.x,c.y,r*1.4*pulsate,0,Math.PI*2); ctx.fill()
      if (isDown&&dur>SHORT_MS*0.5) {
        const ringA=Math.min((dur-SHORT_MS*0.5)/SHORT_MS,1)*alpha
        ctx.globalAlpha=ringA*0.8; ctx.strokeStyle='#cc88ff'; ctx.lineWidth=2
        ctx.shadowColor='#cc88ff'; ctx.shadowBlur=14
        ctx.beginPath(); ctx.arc(c.x,c.y,r*(1.9+0.25*Math.sin(this.pulseT*6)),0,Math.PI*2); ctx.stroke()
      }
      ctx.restore()
    }
  }

  // ── 音效 ─────────────────────────────────────────────────────────
  private getAC(){if(!this.audioCtx)this.audioCtx=new AudioContext();return this.audioCtx}
  private startSound(gemId:number){
    try{const ac=this.getAC();const osc=ac.createOscillator();const gain=ac.createGain()
    osc.connect(gain);gain.connect(ac.destination);osc.type='sine'
    osc.frequency.value=[840,950,1060][(gemId-1)%3]
    gain.gain.setValueAtTime(0,ac.currentTime);gain.gain.linearRampToValueAtTime(0.32,ac.currentTime+0.015)
    osc.start();this.oscNodes[gemId]={osc,gain}}catch{}}
  private stopSound(gemId:number,isLong:boolean){
    const n=this.oscNodes[gemId];if(!n)return
    try{const ac=this.getAC();n.gain.gain.setValueAtTime(n.gain.gain.value,ac.currentTime)
    n.gain.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+(isLong?0.2:0.05))
    n.osc.stop(ac.currentTime+0.3)}catch{}
    delete this.oscNodes[gemId]}

  // ── 碰撞检测 ─────────────────────────────────────────────────────
  private hitGem(x:number,y:number):GemQuad|null{
    if (this.chestState!=='closed') return null
    for (const g of this.gems) {
      if (g.solved) continue
      if (pointInQuad(x,y,g.tl,g.tr,g.br,g.bl)) return g
    }
    return null
  }

  // ── 日志 ─────────────────────────────────────────────────────────
  private logGem(g:GemQuad){
    const {tl,tr,br,bl}=g
    console.log(`%c[宝石${g.id}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`,'color:#ff88ff;font-weight:bold')
  }
  private printAll(){
    console.log('%c=== 粘回 ChestScene.ts gems 初始坐标 ===','color:#00ffcc;font-weight:bold')
    for (const g of this.gems) {
      const {tl,tr,br,bl}=g
      console.log(`%c  { id:${g.id}, tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}}, inputSeq:[], solved:false, glowT:0, solvedGlow:0, solvedPulse:0, flashT:0 },`,'color:#ff88ff')
    }
  }

  // ── 返回箭头 ─────────────────────────────────────────────────────
  private renderReturnArrow(ctx:CanvasRenderingContext2D){
    const pulse=Math.sin(this.pulseT),ax=this.ARROW_X,ay=this.ARROW_Y
    const baseAlpha=this.hoveringBack?0.85:0.32+0.08*pulse
    const scale=this.hoveringBack?1+0.06*Math.sin(this.pulseT*3):1
    ctx.save();ctx.translate(ax,ay);ctx.scale(scale,scale)
    ctx.fillStyle=`rgba(0,0,0,${baseAlpha*0.6})`;ctx.fillRect(-14,-34,60,68)
    ctx.fillStyle=`rgba(255,210,80,${baseAlpha})`
    ctx.fillRect(-4,-8,28,16);ctx.fillRect(24,-16,8,32);ctx.fillRect(32,-8,8,16)
    if(this.hoveringBack){ctx.strokeStyle=`rgba(255,210,80,0.9)`;ctx.lineWidth=2;ctx.strokeRect(-14,-34,60,68)}
    ctx.restore()
  }
  private isArrowHit(x:number,y:number){return x>=this.ARROW_X-10&&x<=this.ARROW_X+56&&y>=this.ARROW_Y-36&&y<=this.ARROW_Y+36}
}
