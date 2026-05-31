import { AssetLoader } from '../engine/AssetLoader'
import { MouseInput } from '../engine/InputManager'
import type { Pt, ParchmentNote, CounterSprite } from '../types'
import { COUNTER_NOTES, COUNTER_SPRITES } from '../data/counterCoords'

const CORNERS = ['tl','tr','br','bl'] as const
const HANDLE_R = 7

function ptDist(ax:number,ay:number,bx:number,by:number){return Math.sqrt((ax-bx)**2+(ay-by)**2)}
function cross(a:Pt,b:Pt,px:number,py:number){return(b.x-a.x)*(py-a.y)-(b.y-a.y)*(px-a.x)}
function pointInQuad(px:number,py:number,a:Pt,b:Pt,c:Pt,d:Pt){
  const s=[cross(a,b,px,py),cross(b,c,px,py),cross(c,d,px,py),cross(d,a,px,py)]
  return s.every(v=>v>=0)||s.every(v=>v<=0)
}
function nextId(ids:number[]){return ids.length===0?1:Math.max(...ids)+1}

export class CounterScene {
  private pulseT       = 0
  private hoveringArrow = false

  notes: ParchmentNote[]   = COUNTER_NOTES.map(n=>({...n, tl:{...n.tl}, tr:{...n.tr}, br:{...n.br}, bl:{...n.bl}, lines:[...n.lines]}))
  sprites: CounterSprite[] = COUNTER_SPRITES.map(s=>({...s, tl:{...s.tl}, tr:{...s.tr}, br:{...s.br}, bl:{...s.bl}}))

  // 精灵图缓存
  private spriteImgs: Map<string, HTMLImageElement> = new Map()

  // Dev 模式
  devMode = false
  private devSubMode: 'note' | 'sprite' = 'sprite'  // 默认精灵子模式

  // 便签编辑
  private devSelNote:   ParchmentNote | null = null
  private devSelCorner: 'tl'|'tr'|'br'|'bl' | null = null
  private devNoteDragging = false
  private devNoteOffX  = 0
  private devNoteOffY  = 0
  private devEditing   = false
  private devEditLine  = 0

  // 精灵编辑（四边形，和便签一样）
  private devSelSprite: CounterSprite | null = null
  private devSpriteCorner: 'tl'|'tr'|'br'|'bl' | null = null
  private devSpriteDragging = false
  private devSpriteDragOffX = 0
  private devSpriteDragOffY = 0
  // 角点拖拽起点（偏移量模式）
  private devSpriteCornerStartX = 0
  private devSpriteCornerStartY = 0
  private devSpriteCornerOrigX  = 0
  private devSpriteCornerOrigY  = 0

  private readonly ARROW_X = 1210
  private readonly ARROW_Y = 360

  constructor(private loader: AssetLoader, private bgSrc: string) {
    // 预加载精灵图
    for (const sp of this.sprites) {
      if (!this.spriteImgs.has(sp.src)) {
        const img = new Image(); img.src = sp.src
        this.spriteImgs.set(sp.src, img)
      }
    }
  }

  // ── 主循环 ────────────────────────────────────────────────────────
  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    this.hoveringArrow = this.isArrowHit(mx, my)
  }

  handleClick(x: number, y: number): string | null {
    if (this.isArrowHit(x, y)) return 'go-lobby'
    if (!this.devMode) {
      // 点击箱子精灵 → 进入箱子近景
      for (const sp of this.sprites) {
        if (pointInQuad(x, y, sp.tl, sp.tr, sp.br, sp.bl)) return 'go-chest'
      }
      // 点击便签 → 打开详情
      for (const note of this.notes) {
        if (pointInQuad(x, y, note.tl, note.tr, note.br, note.bl)) return 'open-note-detail'
      }
    }
    return null
  }

  isHoverable(x: number, y: number): boolean {
    if (this.isArrowHit(x, y)) return true
    if (!this.devMode) {
      for (const sp of this.sprites) {
        if (pointInQuad(x, y, sp.tl, sp.tr, sp.br, sp.bl)) return true
      }
      for (const note of this.notes) {
        if (pointInQuad(x, y, note.tl, note.tr, note.br, note.bl)) return true
      }
    }
    return false
  }

  // ── Dev Mouse ─────────────────────────────────────────────────────
  handleDevMouse(e: MouseInput) {
    if (!this.devMode) return
    if (this.devSubMode === 'sprite') this.handleDevMouseSprite(e)
    else this.handleDevMouseNote(e)
  }

  private handleDevMouseSprite(e: MouseInput) {
    if (e.type === 'down') {
      this.devSpriteDragging = false; this.devSpriteCorner = null
      // 检查已选精灵的四个角点
      if (this.devSelSprite) {
        for (const c of CORNERS) {
          const pt = this.devSelSprite[c]
          if (ptDist(e.x, e.y, pt.x, pt.y) <= HANDLE_R + 6) {
            this.devSpriteCorner = c; this.devSpriteDragging = true
            // 保存拖拽起点（偏移量模式，防止跳跃）
            this.devSpriteCornerStartX = e.x; this.devSpriteCornerStartY = e.y
            this.devSpriteCornerOrigX  = pt.x; this.devSpriteCornerOrigY  = pt.y
            return
          }
        }
        // 整体拖动
        const s = this.devSelSprite
        if (pointInQuad(e.x, e.y, s.tl, s.tr, s.br, s.bl)) {
          this.devSpriteCorner = null; this.devSpriteDragging = true
          this.devSpriteDragOffX = e.x; this.devSpriteDragOffY = e.y; return
        }
      }
      // 点选其他精灵
      const hit = this.sprites.find(s => pointInQuad(e.x, e.y, s.tl, s.tr, s.br, s.bl)) ?? null
      this.devSelSprite = hit
      if (hit) {
        this.devSpriteDragging = true
        this.devSpriteDragOffX = e.x; this.devSpriteDragOffY = e.y
      }
    }

    if (e.type === 'move' && this.devSpriteDragging && this.devSelSprite) {
      const s = this.devSelSprite
      if (this.devSpriteCorner) {
        // 偏移量模式：角点原坐标 + (当前鼠标 - 拖拽起点)
        const dx = Math.round(e.x - this.devSpriteCornerStartX)
        const dy = Math.round(e.y - this.devSpriteCornerStartY)
        s[this.devSpriteCorner] = {
          x: this.devSpriteCornerOrigX + dx,
          y: this.devSpriteCornerOrigY + dy,
        }
      } else {
        const dx = Math.round(e.x - this.devSpriteDragOffX)
        const dy = Math.round(e.y - this.devSpriteDragOffY)
        this.devSpriteDragOffX = e.x; this.devSpriteDragOffY = e.y
        for (const c of CORNERS) s[c] = { x: s[c].x + dx, y: s[c].y + dy }
      }
    }

    if (e.type === 'up') {
      this.devSpriteDragging = false
      if (this.devSelSprite) this.logSprite(this.devSelSprite)
    }
  }

  private handleDevMouseNote(e: MouseInput) {
    if (e.type === 'down') {
      this.devEditing = false
      if (this.devSelNote) {
        for (const c of CORNERS) {
          if (ptDist(e.x, e.y, this.devSelNote[c].x, this.devSelNote[c].y) <= HANDLE_R + 6) {
            this.devSelCorner = c; this.devNoteDragging = true
            this.devNoteOffX = e.x; this.devNoteOffY = e.y; return
          }
        }
        const n = this.devSelNote
        if (pointInQuad(e.x, e.y, n.tl, n.tr, n.br, n.bl)) {
          this.devSelCorner = null; this.devNoteDragging = true
          this.devNoteOffX = e.x; this.devNoteOffY = e.y; return
        }
      }
      const hit = this.notes.find(n => pointInQuad(e.x, e.y, n.tl, n.tr, n.br, n.bl)) ?? null
      this.devSelNote = hit; this.devSelCorner = null
      if (hit) { this.devNoteDragging = true; this.devNoteOffX = e.x; this.devNoteOffY = e.y }
    }
    if (e.type === 'move' && this.devNoteDragging && this.devSelNote) {
      const n = this.devSelNote
      if (this.devSelCorner) {
        // 偏移量：避免跳跃
        const dx = Math.round(e.x - this.devNoteOffX)
        const dy = Math.round(e.y - this.devNoteOffY)
        n[this.devSelCorner] = {
          x: n[this.devSelCorner].x + dx,
          y: n[this.devSelCorner].y + dy,
        }
        this.devNoteOffX = e.x; this.devNoteOffY = e.y
      } else {
        const dx = Math.round(e.x - this.devNoteOffX), dy = Math.round(e.y - this.devNoteOffY)
        this.devNoteOffX = e.x; this.devNoteOffY = e.y
        for (const c of CORNERS) n[c] = { x: n[c].x+dx, y: n[c].y+dy }
      }
    }
    if (e.type === 'up') {
      this.devNoteDragging = false
      if (this.devSelNote) this.logNote(this.devSelNote)
    }
  }

  handleDevKey(key: string) {
    if (!this.devMode) return
    if (key === 'd' || key === 'D') return

    // P = 打印所有坐标
    if (key === 'p' || key === 'P') { this.printAll(); return }

    // S = 切换子模式（精灵/便签）
    if (key === 's' || key === 'S') {
      this.devSubMode = this.devSubMode === 'sprite' ? 'note' : 'sprite'
      this.devSelNote = null; this.devSelSprite = null; return
    }

    // ── 精灵子模式 ──
    if (this.devSubMode === 'sprite') {
      if (key === 'Delete' || key === 'Backspace') {
        if (this.devSelSprite) { this.sprites = this.sprites.filter(s=>s.id!==this.devSelSprite!.id); this.devSelSprite=null }
        return
      }
      if (this.devSelSprite) {
        const s = this.devSelSprite
        const targets = this.devSpriteCorner ? [this.devSpriteCorner] : CORNERS
        const dx = key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
        const dy = key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
        if (dx||dy) for (const c of targets) s[c]={x:s[c].x+dx,y:s[c].y+dy}
      }
      return
    }

    // ── 便签子模式 ──
    if (key === 'n' || key === 'N') {
      const id = nextId(this.notes.map(n=>n.id))
      const note: ParchmentNote = { id, lines:[], tl:{x:400,y:200}, tr:{x:560,y:195}, br:{x:564,y:310}, bl:{x:400,y:314} }
      this.notes.push(note); this.devSelNote = note; return
    }
    if ((key === 'Delete' || key === 'Backspace') && this.devSelNote && !this.devEditing) {
      this.notes = this.notes.filter(n=>n.id!==this.devSelNote!.id); this.devSelNote=null; return
    }

    if (!this.devSelNote) return
    const n = this.devSelNote
    if (key === 'Enter') { this.devEditing = !this.devEditing; return }
    if (this.devEditing) {
      if (key === 'ArrowUp')   { this.devEditLine = Math.max(0, this.devEditLine-1); return }
      if (key === 'ArrowDown') { this.devEditLine = Math.min(n.lines.length-1, this.devEditLine+1); return }
      if (key === 'Backspace') n.lines[this.devEditLine] = n.lines[this.devEditLine].slice(0,-1)
      else if (key === 'Insert') { n.lines.splice(this.devEditLine+1, 0, ''); this.devEditLine++ }
      else if (key.length===1) n.lines[this.devEditLine] += key
      return
    }
    const targets = this.devSelCorner ? [this.devSelCorner] : CORNERS
    const dx = key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
    const dy = key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
    if (dx||dy) for (const c of targets) n[c]={x:n[c].x+dx,y:n[c].y+dy}
  }

  // ── 渲染 ──────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    // 渲染精灵图（在便签之前，便签压在上面）
    for (const sp of this.sprites) {
      this.renderSprite(ctx, sp)
    }

    for (const note of this.notes) {
      const isSel = this.devMode && this.devSelNote?.id === note.id
      this.renderParchment(ctx, note, isSel)
    }

    this.renderReturnArrow(ctx)

    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H - 22, 280, 22)
    ctx.fillStyle = '#888'; ctx.font = '11px monospace'; ctx.textAlign = 'left'
    ctx.fillText('ESC / 点击箭头 离开营业台', 8, H - 6)

    if (this.devMode) this.renderDevHud(ctx, W, H)
  }

  // ── 精灵图渲染（仿射变换，四边形） ──────────────────────────────
  private renderSprite(ctx: CanvasRenderingContext2D, sp: CounterSprite) {
    const img = this.spriteImgs.get(sp.src)
    const {tl,tr,bl} = sp
    const ax = tr.x-tl.x, ay = tr.y-tl.y   // x 轴
    const bx = bl.x-tl.x, by = bl.y-tl.y   // y 轴

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save()
      ctx.setTransform(ax, ay, bx, by, tl.x, tl.y)
      ctx.drawImage(img, 0, 0, 1, 1)
      ctx.restore()
    }

    // Dev 模式覆盖
    if (this.devMode && this.devSubMode === 'sprite') {
      const selected = this.devSelSprite?.id === sp.id

      // 四边形轮廓
      ctx.beginPath()
      ctx.moveTo(sp.tl.x,sp.tl.y); ctx.lineTo(sp.tr.x,sp.tr.y)
      ctx.lineTo(sp.br.x,sp.br.y); ctx.lineTo(sp.bl.x,sp.bl.y); ctx.closePath()
      ctx.strokeStyle = selected ? '#00ccff' : 'rgba(0,200,255,0.3)'
      ctx.lineWidth = selected ? 2 : 1
      ctx.setLineDash(selected ? [] : [4,4]); ctx.stroke(); ctx.setLineDash([])

      // 四角手柄
      if (selected) {
        for (const c of CORNERS) {
          const pt = sp[c]
          const isSel = this.devSpriteCorner === c
          ctx.beginPath(); ctx.arc(pt.x, pt.y, HANDLE_R, 0, Math.PI*2)
          ctx.fillStyle = isSel ? '#ffff00' : '#00ccff'; ctx.fill()
          ctx.strokeStyle='#003344'; ctx.lineWidth=1.5; ctx.stroke()
        }
      }
    }
  }

  // ── 羊皮纸便签渲染 ────────────────────────────────────────────────
  private renderParchment(ctx: CanvasRenderingContext2D, n: ParchmentNote, selected: boolean) {
    const {tl,tr,bl} = n
    const ax = tr.x-tl.x, ay = tr.y-tl.y   // x 轴向量
    const bx = bl.x-tl.x, by = bl.y-tl.y   // y 轴向量
    const ww = Math.sqrt(ax*ax+ay*ay)
    const hh = Math.sqrt(bx*bx+by*by)

    ctx.save()
    // 仿射变换：单位正方形 → 四边形
    ctx.setTransform(ax, ay, bx, by, tl.x, tl.y)

    // ── 阴影 ──
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.fillRect(0.03, 0.04, 1, 1)

    // ── 纸张底色（暖色渐变，模拟老化羊皮纸） ──
    const bg = ctx.createLinearGradient(0,0,1,1)
    bg.addColorStop(0,   '#f5e6c2')
    bg.addColorStop(0.3, '#edddb0')
    bg.addColorStop(0.7, '#e8d49e')
    bg.addColorStop(1,   '#ddc790')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1, 1)

    // ── 纸张纹理（细颗粒） ──
    const seed = n.id * 137
    ctx.fillStyle = 'rgba(120,80,20,0.04)'
    for (let i=0;i<30;i++) {
      const rx = ((seed*(i+1)*31)%100)/100
      const ry = ((seed*(i+1)*17)%100)/100
      ctx.fillRect(rx, ry, 0.018, 0.006)
    }

    // ── 边缘烧焦效果（四边向内渐变） ──
    const e = 0.06
    const edgeGrad = (x0:number,y0:number,x1:number,y1:number) => {
      const g = ctx.createLinearGradient(x0,y0,x1,y1)
      g.addColorStop(0, 'rgba(90,45,5,0.55)')
      g.addColorStop(1, 'rgba(90,45,5,0)')
      return g
    }
    ctx.fillStyle = edgeGrad(0,0,e,0); ctx.fillRect(0,0,e,1)          // 左
    ctx.fillStyle = edgeGrad(1,0,1-e,0); ctx.fillRect(1-e,0,e,1)     // 右
    ctx.fillStyle = edgeGrad(0,0,0,e); ctx.fillRect(0,0,1,e)          // 上
    ctx.fillStyle = edgeGrad(0,1,0,1-e); ctx.fillRect(0,1-e,1,e)     // 下

    // ── 折角（右上角） ──
    const foldSize = 0.12
    ctx.fillStyle = 'rgba(90,50,10,0.25)'
    ctx.beginPath()
    ctx.moveTo(1-foldSize, 0); ctx.lineTo(1, foldSize); ctx.lineTo(1, 0)
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(80,40,5,0.4)'; ctx.lineWidth = 0.008
    ctx.beginPath(); ctx.moveTo(1-foldSize, 0); ctx.lineTo(1, foldSize); ctx.stroke()

    // ── 水平横线（淡淡的） ──
    ctx.strokeStyle = 'rgba(140,90,30,0.2)'; ctx.lineWidth = 0.008
    const lineSpacing = 0.12
    for (let y = 0.18; y < 0.95; y += lineSpacing) {
      ctx.beginPath(); ctx.moveTo(0.06,y); ctx.lineTo(0.94,y); ctx.stroke()
    }

    // ── 左侧红色竖线（账本感） ──
    ctx.strokeStyle = 'rgba(180,60,40,0.35)'; ctx.lineWidth = 0.012
    ctx.beginPath(); ctx.moveTo(0.12,0.04); ctx.lineTo(0.12,0.96); ctx.stroke()

    // ── 外轮廓（略不规则，像手撕纸边） ──
    ctx.strokeStyle = selected ? '#00ccff' : 'rgba(110,65,15,0.8)'
    ctx.lineWidth = selected ? 0.025 : 0.015
    ctx.strokeRect(0, 0, 1, 1)

    // ── 文字（用仿射变换内的单位空间写） ──
    const fontSize = Math.max(9/hh, 0.055)
    ctx.fillStyle = 'rgba(55,28,8,0.9)'
    ctx.font = `bold ${fontSize}px monospace`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'

    const margin = 0.15
    const lineH  = fontSize * 1.6

    for (let i=0;i<n.lines.length;i++) {
      const ly = margin + i * lineH
      if (ly > 0.95) break
      const txt = n.lines[i]
      // 编辑光标
      if (this.devEditing && this.devSelNote?.id===n.id && i===this.devEditLine) {
        ctx.fillStyle = 'rgba(0,100,200,0.15)'
        ctx.fillRect(0.06, ly - 0.01, 0.88, lineH)
        ctx.fillStyle = 'rgba(55,28,8,0.9)'
        ctx.fillText(txt + '|', margin, ly)
      } else {
        ctx.fillText(txt, margin, ly)
      }
    }

    ctx.restore()

    // ── Dev 模式角点手柄（世界坐标，避免变换变形） ──
    if (selected) {
      const corners: Array<['tl'|'tr'|'br'|'bl', Pt]> = [['tl',n.tl],['tr',n.tr],['br',n.br],['bl',n.bl]]
      for (const [c, pt] of corners) {
        const isSel = this.devSelCorner === c
        ctx.beginPath(); ctx.arc(pt.x, pt.y, HANDLE_R, 0, Math.PI*2)
        ctx.fillStyle = isSel ? '#ffff00' : '#00ccff'; ctx.fill()
        ctx.strokeStyle = '#003344'; ctx.lineWidth=1.5; ctx.stroke()
      }
    }
  }

  // ── Dev HUD ──────────────────────────────────────────────────────
  private renderDevHud(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.fillStyle='rgba(0,0,0,0.85)'; ctx.fillRect(0,0,W,26)
    ctx.font='bold 12px monospace'; ctx.textAlign='left'
    ctx.fillStyle='#ff4444'; ctx.fillText('◆ DEV [营业台]',8,17)

    const sm = this.devSubMode
    ctx.fillStyle = sm==='sprite'?'#00ccff':'#555'; ctx.fillText('[精灵]',170,17)
    ctx.fillStyle = sm==='note'  ?'#ffcc33':'#555'; ctx.fillText('[便签]',220,17)
    ctx.fillStyle='#444'; ctx.fillText('S切换  Del删除  P输出  ↑↓←→微调',270,17)

    ctx.fillStyle='rgba(0,0,0,0.9)'; ctx.fillRect(0,H-28,W,28)
    ctx.font='11px monospace'; ctx.textAlign='left'

    if (sm==='sprite') {
      const s=this.devSelSprite
      if (s) {
        ctx.fillStyle='#00ccff'
        const c2=this.devSpriteCorner
        ctx.fillText(c2
          ? `[精灵 #${s.id}] 角:${c2.toUpperCase()} (${s[c2].x},${s[c2].y})  ↑↓←→微调`
          : `[精灵 #${s.id}] 拖内部整体移 · 拖四角调透视形状`, 8, H-9)
      } else { ctx.fillStyle='#555'; ctx.fillText('点击精灵选中 · S切换到便签模式',8,H-9) }
    } else {
      const n=this.devSelNote
      if (n) {
        ctx.fillStyle='#ffcc33'
        if (this.devEditing) ctx.fillText(`[便签 #${n.id}] 编辑第${this.devEditLine+1}行 · Enter确认 · Insert新行`,8,H-9)
        else ctx.fillText(`[便签 #${n.id}] 拖内部移位 · 拖角点调透视 · Enter编辑文字`,8,H-9)
      } else { ctx.fillStyle='#555'; ctx.fillText('点击便签选中 · N新增 · S切换到精灵模式',8,H-9) }
    }
  }

  private logSprite(s: CounterSprite) {
    const {tl,tr,br,bl}=s
    console.log(`%c[精灵 #${s.id}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#00ccff;font-weight:bold')
  }

  private logNote(n: ParchmentNote) {
    const {tl,tr,br,bl}=n
    console.log(`%c[便签 #${n.id}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#f4c86a;font-weight:bold')
  }

  private printAll() {
    console.log('%c=== 粘回 src/data/counterCoords.ts ===', 'color:#00ffcc;font-weight:bold')
    console.log('%cexport const COUNTER_SPRITES: CounterSprite[] = [', 'color:#00ccff')
    for (const s of this.sprites) {
      const {tl,tr,br,bl}=s
      console.log(`%c  { id:${s.id}, src:'${s.src}', tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#00ccff')
    }
    console.log('%c]', 'color:#00ccff')
    console.log('%cexport const COUNTER_NOTES: ParchmentNote[] = [', 'color:#f4c86a')
    for (const n of this.notes) {
      const {tl,tr,br,bl}=n
      const lines = JSON.stringify(n.lines)
      console.log(`%c  { id:${n.id}, lines:${lines}, tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#f4c86a')
    }
    console.log('%c]', 'color:#f4c86a')
  }

  // ── 返回箭头 ──────────────────────────────────────────────────────
  private renderReturnArrow(ctx: CanvasRenderingContext2D) {
    const pulse = Math.sin(this.pulseT)
    const ax=this.ARROW_X, ay=this.ARROW_Y
    const baseAlpha = this.hoveringArrow ? 0.85 : 0.32+0.08*pulse
    const scale = this.hoveringArrow ? 1+0.06*Math.sin(this.pulseT*3) : 1
    ctx.save(); ctx.translate(ax,ay); ctx.scale(scale,scale)
    ctx.fillStyle=`rgba(0,0,0,${baseAlpha*0.6})`; ctx.fillRect(-14,-34,60,68)
    ctx.fillStyle=`rgba(255,210,80,${baseAlpha})`
    ctx.fillRect(-4,-8,28,16); ctx.fillRect(24,-16,8,32); ctx.fillRect(32,-8,8,16)
    if (this.hoveringArrow) {
      ctx.strokeStyle=`rgba(255,210,80,0.9)`; ctx.lineWidth=2; ctx.strokeRect(-14,-34,60,68)
    }
    ctx.restore()
  }

  private isArrowHit(x:number,y:number){
    return x>=this.ARROW_X-10&&x<=this.ARROW_X+56&&y>=this.ARROW_Y-36&&y<=this.ARROW_Y+36
  }
}
