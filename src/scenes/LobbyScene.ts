import { AssetLoader } from '../engine/AssetLoader'
import { MouseInput } from '../engine/InputManager'
import type { SharedState, Pt, StickerQuad, ScreenQuad, SignBoard } from '../types'
import { LOBBY_STICKERS, LOBBY_SCREENS, LOBBY_SIGNS } from '../data/lobbyCoords'

interface HotZone {
  x: number; y: number; w: number; h: number
  label: string; action: string; statusText: string
}

type DevHandle  = 'move' | 'tl' | 'tr' | 'bl' | 'br'
type DevSubMode = 'hotzone' | 'sticker' | 'screen' | 'sign'

const HANDLE_R = 7
const CORNERS  = ['tl', 'tr', 'br', 'bl'] as const

export class LobbyScene {
  // ── 热区 ──────────────────────────────────────────────────────────
  zones: HotZone[] = [
    { x: 84,   y: 32,  w: 284, h: 601, label: '营业台 ▶',  action: 'go-counter',   statusText: '点击查看营业台' },
    { x: 462,  y: 121, w: 394, h: 206, label: '走近看看 ▶', action: 'go-entrance',  statusText: '走近看看' },
    { x: 1090, y: 172, w: 107, h: 289, label: '侧门 ▶',    action: 'go-side-door', statusText: '走近侧门' },
    { x: 558,  y: 328, w: 523, h: 358, label: '电脑区 ▶',  action: 'go-pc',        statusText: '走近电脑区' },
  ]

  // 坐标数据从 src/data/lobbyCoords.ts 加载，调整后按 P 输出再粘回那个文件
  stickers: StickerQuad[] = LOBBY_STICKERS.map(s => ({...s}))
  screens:  ScreenQuad[]  = LOBBY_SCREENS.map(s => ({...s}))
  signs:    SignBoard[]   = LOBBY_SIGNS.map(s => ({...s}))

  // ── 通用状态 ──────────────────────────────────────────────────────
  private hoverZone: HotZone | null = null
  private pulseT = 0
  private crtT   = 0
  private mouseX = 0
  private mouseY = 0

  // ── Dev 模式 ──────────────────────────────────────────────────────
  devMode = false
  private devSubMode: DevSubMode = 'hotzone'

  // 热区编辑
  private devSelectedIdx = 0
  private devDragging: DevHandle | null = null
  private devDragStart = { mx:0, my:0, zx:0, zy:0, zw:0, zh:0 }

  // 标签编辑
  private devSelSticker: StickerQuad | null = null
  private devSelStickerCorner: 'tl'|'tr'|'br'|'bl'|null = null
  private devStickerDragging = false
  private devStickerDragOffX = 0
  private devStickerDragOffY = 0
  private devEditing = false

  // 告示牌编辑
  private devSelSign: SignBoard | null = null
  private devSignHandle: 'move'|'tl'|'tr'|'bl'|'br' | null = null
  private devSignDragStart = { mx:0, my:0, x:0, y:0, w:0, h:0 }

  // 屏幕编辑
  private devSelScreen: ScreenQuad | null = null
  private devSelCorner: 'tl'|'tr'|'br'|'bl'|null = null
  private devScrDragging = false
  private devScrDragOffX = 0
  private devScrDragOffY = 0

  constructor(
    private loader: AssetLoader,
    private bgSrc: string,
    private shared: SharedState,
  ) {}

  // ── 主循环 ────────────────────────────────────────────────────────
  update(dt: number, mx: number, my: number) {
    this.mouseX = mx; this.mouseY = my
    this.pulseT += dt * 2.5
    this.crtT   += dt
    if (!this.devMode) {
      this.hoverZone = this.zones.find(z =>
        mx>=z.x && mx<=z.x+z.w && my>=z.y && my<=z.y+z.h,
      ) ?? null
    }
  }

  handleClick(x: number, y: number): string | null {
    if (this.devMode) return null
    return this.zones.find(z =>
      x>=z.x && x<=z.x+z.w && y>=z.y && y<=z.y+z.h,
    )?.action ?? null
  }

  // ── Dev Mouse ─────────────────────────────────────────────────────
  handleDevMouse(e: MouseInput) {
    if (!this.devMode) return
    if (this.devSubMode === 'sticker') { this.handleDevMouseSticker(e); return }
    if (this.devSubMode === 'screen')  { this.handleDevMouseScreen(e);  return }
    if (this.devSubMode === 'sign')    { this.handleDevMouseSign(e);    return }
    this.handleDevMouseHotzone(e)
  }

  private handleDevMouseSign(e: MouseInput) {
    const H = 10  // 手柄捕捉半径

    if (e.type === 'down') {
      this.devEditing = false
      if (this.devSelSign) {
        const sg = this.devSelSign
        const corners = [
          { id:'tl' as const, cx:sg.x,      cy:sg.y      },
          { id:'tr' as const, cx:sg.x+sg.w,  cy:sg.y      },
          { id:'bl' as const, cx:sg.x,      cy:sg.y+sg.h  },
          { id:'br' as const, cx:sg.x+sg.w,  cy:sg.y+sg.h },
        ]
        const hitCorner = corners.find(c => Math.abs(e.x-c.cx)<H+2 && Math.abs(e.y-c.cy)<H+2)
        if (hitCorner) {
          this.devSignHandle = hitCorner.id
          this.devSignDragStart = { mx:e.x, my:e.y, x:sg.x, y:sg.y, w:sg.w, h:sg.h }
          return
        }
        // 点在板内 → 整体移动
        if (e.x>=sg.x && e.x<=sg.x+sg.w && e.y>=sg.y && e.y<=sg.y+sg.h) {
          this.devSignHandle = 'move'
          this.devSignDragStart = { mx:e.x, my:e.y, x:sg.x, y:sg.y, w:sg.w, h:sg.h }
          return
        }
      }
      // 点选其他告示牌
      const hit = this.signs.find(sg => e.x>=sg.x && e.x<=sg.x+sg.w && e.y>=sg.y && e.y<=sg.y+sg.h) ?? null
      this.devSelSign = hit
      if (hit) {
        this.devSignHandle = 'move'
        this.devSignDragStart = { mx:e.x, my:e.y, x:hit.x, y:hit.y, w:hit.w, h:hit.h }
      } else {
        this.devSignHandle = null
      }
    }

    if (e.type === 'move' && this.devSignHandle && this.devSelSign) {
      const sg = this.devSelSign
      const {mx,my,x,y,w,h} = this.devSignDragStart
      const dx = Math.round(e.x-mx), dy = Math.round(e.y-my)
      if      (this.devSignHandle==='move') { sg.x=x+dx; sg.y=y+dy }
      else if (this.devSignHandle==='tl')   { sg.x=x+dx; sg.y=y+dy; sg.w=Math.max(40,w-dx); sg.h=Math.max(28,h-dy) }
      else if (this.devSignHandle==='tr')   { sg.y=y+dy; sg.w=Math.max(40,w+dx); sg.h=Math.max(28,h-dy) }
      else if (this.devSignHandle==='bl')   { sg.x=x+dx; sg.w=Math.max(40,w-dx); sg.h=Math.max(28,h+dy) }
      else if (this.devSignHandle==='br')   { sg.w=Math.max(40,w+dx); sg.h=Math.max(28,h+dy) }
    }

    if (e.type === 'up') {
      this.devSignHandle = null
      if (this.devSelSign) this.logSign(this.devSelSign)
    }
  }

  private handleDevMouseHotzone(e: MouseInput) {
    const z = this.zones[this.devSelectedIdx]
    const H = 8

    if (e.type === 'down') {
      const clickedIdx = this.zones.findIndex(
        zz => e.x>=zz.x && e.x<=zz.x+zz.w && e.y>=zz.y && e.y<=zz.y+zz.h,
      )
      if (clickedIdx !== -1 && clickedIdx !== this.devSelectedIdx) {
        this.devSelectedIdx = clickedIdx; return
      }
      const corners = [
        {id:'tl' as DevHandle, cx:z.x,      cy:z.y},
        {id:'tr' as DevHandle, cx:z.x+z.w,  cy:z.y},
        {id:'bl' as DevHandle, cx:z.x,      cy:z.y+z.h},
        {id:'br' as DevHandle, cx:z.x+z.w,  cy:z.y+z.h},
      ]
      const hit = corners.find(c => Math.abs(e.x-c.cx)<H+4 && Math.abs(e.y-c.cy)<H+4)
      if (hit) { this.devDragging = hit.id }
      else if (e.x>=z.x && e.x<=z.x+z.w && e.y>=z.y && e.y<=z.y+z.h) { this.devDragging = 'move' }
      this.devDragStart = {mx:e.x, my:e.y, zx:z.x, zy:z.y, zw:z.w, zh:z.h}
    }
    if (e.type === 'move' && this.devDragging) {
      const dx = Math.round(e.x - this.devDragStart.mx)
      const dy = Math.round(e.y - this.devDragStart.my)
      const {zx,zy,zw,zh} = this.devDragStart
      if      (this.devDragging==='move') { z.x=zx+dx; z.y=zy+dy }
      else if (this.devDragging==='tl')   { z.x=zx+dx; z.y=zy+dy; z.w=Math.max(30,zw-dx); z.h=Math.max(30,zh-dy) }
      else if (this.devDragging==='tr')   { z.y=zy+dy; z.w=Math.max(30,zw+dx); z.h=Math.max(30,zh-dy) }
      else if (this.devDragging==='bl')   { z.x=zx+dx; z.w=Math.max(30,zw-dx); z.h=Math.max(30,zh+dy) }
      else if (this.devDragging==='br')   { z.w=Math.max(30,zw+dx); z.h=Math.max(30,zh+dy) }
    }
    if (e.type === 'up' && this.devDragging) {
      this.devDragging = null
      console.log(`%c[${z.label}]  x:${z.x}  y:${z.y}  w:${z.w}  h:${z.h}`, 'color:#ffcc33;font-weight:bold')
    }
  }

  private handleDevMouseSticker(e: MouseInput) {
    if (e.type === 'down') {
      this.devEditing = false
      if (this.devSelSticker) {
        for (const c of CORNERS) {
          const pt = this.devSelSticker[c]
          if (ptDist(e.x,e.y,pt.x,pt.y) <= HANDLE_R+4) {
            this.devSelStickerCorner = c; this.devStickerDragging = true; return
          }
        }
      }
      const hit = this.hitSticker(e.x, e.y)
      if (hit) {
        this.devSelSticker = hit; this.devSelStickerCorner = null
        this.devStickerDragging = true
        this.devStickerDragOffX = e.x; this.devStickerDragOffY = e.y
      } else { this.devSelSticker = null; this.devSelStickerCorner = null }
    }
    if (e.type === 'move' && this.devStickerDragging && this.devSelSticker) {
      const s = this.devSelSticker
      if (this.devSelStickerCorner) {
        s[this.devSelStickerCorner] = {x:Math.round(e.x), y:Math.round(e.y)}
      } else {
        const dx=Math.round(e.x-this.devStickerDragOffX), dy=Math.round(e.y-this.devStickerDragOffY)
        this.devStickerDragOffX=e.x; this.devStickerDragOffY=e.y
        for (const c of CORNERS) s[c]={x:s[c].x+dx, y:s[c].y+dy}
      }
    }
    if (e.type === 'up') {
      this.devStickerDragging = false
      if (this.devSelSticker) this.logSticker(this.devSelSticker)
    }
  }

  private handleDevMouseScreen(e: MouseInput) {
    if (e.type === 'down') {
      this.devScrDragging = false; this.devSelCorner = null
      if (this.devSelScreen) {
        for (const c of CORNERS) {
          const pt = this.devSelScreen[c]
          if (ptDist(e.x,e.y,pt.x,pt.y) <= HANDLE_R+4) {
            this.devSelCorner = c; this.devScrDragging = true; return
          }
        }
      }
      const hit = this.hitScreen(e.x, e.y)
      if (hit) {
        this.devSelScreen = hit; this.devSelCorner = null
        this.devScrDragging = true
        this.devScrDragOffX = e.x; this.devScrDragOffY = e.y
      } else { this.devSelScreen = null }
    }
    if (e.type === 'move' && this.devScrDragging && this.devSelScreen) {
      const sc = this.devSelScreen
      if (this.devSelCorner) {
        sc[this.devSelCorner] = {x:Math.round(e.x), y:Math.round(e.y)}
      } else {
        const dx=Math.round(e.x-this.devScrDragOffX), dy=Math.round(e.y-this.devScrDragOffY)
        this.devScrDragOffX=e.x; this.devScrDragOffY=e.y
        for (const c of CORNERS) sc[c]={x:sc[c].x+dx, y:sc[c].y+dy}
      }
    }
    if (e.type === 'up') {
      this.devScrDragging = false
      if (this.devSelScreen) this.logScreen(this.devSelScreen)
    }
  }

  // ── Dev Key ───────────────────────────────────────────────────────
  handleDevKey(key: string) {
    if (!this.devMode) return
    if (key === 'd' || key === 'D') return

    // 电源切换（同步 sharedState）
    if (key === '0') {
      this.shared.powerRestored = !this.shared.powerRestored
      console.log(`%c[电源] ${this.shared.powerRestored ? '✓' : '✗'}`, `color:${this.shared.powerRestored?'#00ff88':'#ff6666'};font-weight:bold`)
      return
    }
    // 子模式切换
    if (key === 's' || key === 'S') {
      const modes: DevSubMode[] = ['hotzone','sticker','screen','sign']
      this.devSubMode = modes[(modes.indexOf(this.devSubMode)+1)%4]
      this.devSelSticker=null; this.devSelScreen=null; this.devSelStickerCorner=null; this.devSelCorner=null; this.devSelSign=null
      return
    }
    // 打印坐标
    if (key === 'p' || key === 'P') { this.printAll(); return }

    if (this.devSubMode === 'sign') {
      if (key==='n'||key==='N') {
        const id = Math.max(0, ...this.signs.map(s=>s.id)) + 1
        const sg: SignBoard = { id, text:'新告示', style:'wood', x:400, y:300, w:120, h:60 }
        this.signs.push(sg); this.devSelSign = sg; return
      }
      if ((key==='Delete'||key==='Backspace') && this.devSelSign && !this.devEditing) {
        this.signs = this.signs.filter(s => s.id !== this.devSelSign!.id)
        this.devSelSign = null; return
      }
      if (!this.devSelSign) return
      const sg = this.devSelSign
      if (key === 'Enter') { this.devEditing = !this.devEditing; return }
      if (this.devEditing) {
        if (key==='Backspace') sg.text = sg.text.slice(0,-1)
        else if (key==='n' && sg.text.endsWith('\\')) sg.text = sg.text.slice(0,-1) + '\n'
        else if (key.length===1) sg.text += key
        return
      }
      if (key==='ArrowLeft')  { sg.x -= 1 }
      if (key==='ArrowRight') { sg.x += 1 }
      if (key==='ArrowUp')    { sg.y -= 1 }
      if (key==='ArrowDown')  { sg.y += 1 }
      return
    }

    if (this.devSubMode === 'screen') {
      if (key==='n'||key==='N') {
        const id = nextId(this.screens.map(s=>s.id))
        const sc: ScreenQuad = {id, label:'??', tl:{x:500,y:300}, tr:{x:600,y:300}, br:{x:600,y:360}, bl:{x:500,y:360}}
        this.screens.push(sc); this.devSelScreen=sc
        return
      }
      if ((key==='Delete'||key==='Backspace') && this.devSelScreen) {
        this.screens = this.screens.filter(s=>s.id!==this.devSelScreen!.id)
        this.devSelScreen=null; return
      }
      if (this.devSelScreen) {
        const sc=this.devSelScreen
        const targets = this.devSelCorner ? [this.devSelCorner] : CORNERS
        const dx=key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
        const dy=key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
        if (dx||dy) { for (const c of targets) sc[c]={x:sc[c].x+dx,y:sc[c].y+dy}; this.logScreen(sc) }
        if (key==='Enter') { this.devEditing=!this.devEditing; return }
        if (this.devEditing) {
          if (key==='Backspace') sc.label=sc.label.slice(0,-1)
          else if (key.length===1) sc.label+=key
        }
      }
      return
    }

    if (this.devSubMode === 'sticker') {
      if (key==='n'||key==='N') {
        const id = nextId(this.stickers.map(s=>s.id))
        const st: StickerQuad = {id, value:'00', tl:{x:500,y:350}, tr:{x:536,y:350}, br:{x:536,y:372}, bl:{x:500,y:372}}
        this.stickers.push(st); this.devSelSticker=st; return
      }
      if ((key==='Delete'||key==='Backspace') && this.devSelSticker && !this.devEditing) {
        this.stickers=this.stickers.filter(s=>s.id!==this.devSelSticker!.id)
        this.devSelSticker=null; return
      }
      if (!this.devSelSticker) return
      const s=this.devSelSticker
      if (key==='Enter') { this.devEditing=!this.devEditing; return }
      if (this.devEditing) {
        if (key==='Backspace') s.value=s.value.slice(0,-1)
        else if (key.length===1) s.value+=key
        return
      }
      const targets = this.devSelStickerCorner ? [this.devSelStickerCorner] : CORNERS
      const dx=key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
      const dy=key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
      if (dx||dy) { for (const c of targets) s[c]={x:s[c].x+dx,y:s[c].y+dy}; this.logSticker(s) }
    }
  }

  // ── Render ────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    // 屏幕 + 标签 + 告示牌（始终渲染）
    this.renderScreens(ctx)
    for (const s of this.stickers) {
      const isSel = this.devMode && this.devSubMode==='sticker' && this.devSelSticker?.id===s.id
      this.renderStickerQuad(ctx, s, isSel)
    }
    for (const sg of this.signs) {
      const isSel = this.devMode && this.devSubMode==='sign' && this.devSelSign?.id===sg.id
      this.renderSignBoard(ctx, sg, isSel)
    }

    const pulse = Math.sin(this.pulseT)

    if (this.devMode) {
      if (this.devSubMode === 'hotzone') {
        this.zones.forEach((z, i) => this.renderDevOverlayHotzone(ctx, z, i, H))
      }
      this.renderDevHudOverlay(ctx, W, H)
      return
    }

    // 正常模式热区
    for (const z of this.zones) {
      const isHover = z === this.hoverZone
      if (isHover) {
        ctx.fillStyle = `rgba(255,200,50,${0.15+0.07*pulse})`
        ctx.fillRect(z.x, z.y, z.w, z.h)
      }
      ctx.strokeStyle = `rgba(255,200,50,${isHover?0.85+0.1*pulse:0.28+0.1*pulse})`
      ctx.lineWidth = isHover ? 2 : 1
      ctx.setLineDash([5,4])
      ctx.strokeRect(z.x+1,z.y+1,z.w-2,z.h-2)
      ctx.setLineDash([])
      if (isHover) {
        const lx=z.x+z.w/2, ly=Math.min(z.y+z.h+18,H-8)
        ctx.fillStyle='rgba(0,0,0,0.78)'; ctx.fillRect(lx-52,ly-15,104,19)
        ctx.fillStyle='#ffcc33'; ctx.font='bold 12px monospace'
        ctx.textAlign='center'; ctx.fillText(z.label,lx,ly); ctx.textAlign='left'
        ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(0,H-22,260,22)
        ctx.fillStyle='#ffcc33'; ctx.font='11px monospace'
        ctx.fillText(z.statusText,8,H-6)
      }
    }
  }

  // ── 屏幕渲染（CRT 效果）──────────────────────────────────────────
  private renderScreens(ctx: CanvasRenderingContext2D) {
    const scanOffset = (this.crtT * 28) % 6
    const flicker    = 0.82 + Math.sin(this.crtT*11.3)*0.09 + Math.sin(this.crtT*37.7)*0.04

    for (const sc of this.screens) {
      const {tl,tr,br,bl} = sc
      const selected = this.devMode && this.devSubMode==='screen' && this.devSelScreen?.id===sc.id

      const drawPath = () => {
        ctx.beginPath()
        ctx.moveTo(tl.x,tl.y); ctx.lineTo(tr.x,tr.y)
        ctx.lineTo(br.x,br.y); ctx.lineTo(bl.x,bl.y)
        ctx.closePath()
      }

      if (this.shared.powerRestored) {
        const cx=(tl.x+tr.x+br.x+bl.x)/4, cy=(tl.y+tr.y+br.y+bl.y)/4
        const r = Math.max(
          ptDist(cx,cy,tl.x,tl.y), ptDist(cx,cy,br.x,br.y),
          ptDist(cx,cy,tr.x,tr.y), ptDist(cx,cy,bl.x,bl.y),
        ) * 1.1
        const minX=Math.min(tl.x,tr.x,br.x,bl.x)-8, minY=Math.min(tl.y,tr.y,br.y,bl.y)-8
        const maxX=Math.max(tl.x,tr.x,br.x,bl.x)+8, maxY=Math.max(tl.y,tr.y,br.y,bl.y)+8

        ctx.save(); drawPath(); ctx.clip()

        ctx.fillStyle=`rgba(160,210,255,${0.08*flicker})`
        ctx.fillRect(minX,minY,maxX-minX,maxY-minY)

        const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,r)
        glow.addColorStop(0,   `rgba(200,235,255,${0.22*flicker})`)
        glow.addColorStop(0.45,`rgba(170,220,255,${0.10*flicker})`)
        glow.addColorStop(1,   'rgba(100,160,220,0)')
        ctx.fillStyle=glow; ctx.fillRect(minX,minY,maxX-minX,maxY-minY)

        const vig=ctx.createRadialGradient(cx,cy,r*0.25,cx,cy,r)
        vig.addColorStop(0,'rgba(0,5,20,0)'); vig.addColorStop(1,'rgba(0,5,20,0.30)')
        ctx.fillStyle=vig; ctx.fillRect(minX,minY,maxX-minX,maxY-minY)

        ctx.fillStyle=`rgba(0,15,40,${0.10*flicker})`
        for (let y=minY-6+scanOffset; y<maxY+6; y+=6) ctx.fillRect(minX,y,maxX-minX,2)

        ctx.restore()
      }

      if (this.devMode) {
        drawPath()
        ctx.strokeStyle=selected?'#ff88ff':'rgba(0,255,200,0.65)'
        ctx.lineWidth=selected?2:1
        ctx.setLineDash(selected?[]:[4,3]); ctx.stroke(); ctx.setLineDash([])
        ctx.fillStyle=selected?'#ff88ff':'rgba(0,255,200,0.8)'
        ctx.font='10px monospace'; ctx.textAlign='left'
        ctx.fillText(sc.label, tl.x+3, tl.y+12)
        for (const c of CORNERS) {
          const pt=sc[c], isSelCorner=selected&&this.devSelCorner===c
          ctx.beginPath(); ctx.arc(pt.x,pt.y,HANDLE_R,0,Math.PI*2)
          ctx.fillStyle=isSelCorner?'#ffff00':selected?'#ff88ff':'rgba(0,255,200,0.45)'
          ctx.fill(); ctx.strokeStyle=isSelCorner?'#996600':'#002211'; ctx.lineWidth=1.5; ctx.stroke()
        }
      }
    }
  }

  // ── 座位号标签（四边形仿射变换） ──────────────────────────────────
  private renderStickerQuad(ctx: CanvasRenderingContext2D, s: StickerQuad, selected: boolean) {
    const {tl,tr,bl} = s
    const seed=s.id*137
    const r=200+(seed%18), g=168+((seed*3)%18), b=60+((seed*7)%20)
    const ax=tr.x-tl.x, ay=tr.y-tl.y
    const bx=bl.x-tl.x, by=bl.y-tl.y
    const ww=Math.sqrt(ax*ax+ay*ay), hh=Math.sqrt(bx*bx+by*by)

    ctx.save()
    ctx.setTransform(ax,ay,bx,by,tl.x,tl.y)

    ctx.fillStyle=`rgb(${r},${g},${b})`; ctx.fillRect(0,0,1,1)

    const e=Math.min(3/hh,0.18)
    ctx.fillStyle='rgba(80,40,0,0.18)'
    ctx.fillRect(0,0,1,e); ctx.fillRect(0,1-e,1,e)
    ctx.fillRect(0,0,e,1); ctx.fillRect(1-e,0,e,1)

    ctx.strokeStyle=selected?'#00ccff':`rgba(${r-60},${g-60},0,0.9)`
    ctx.lineWidth=selected?2.5/ww:1/ww; ctx.strokeRect(0,0,1,1)

    const tabW=0.28, tabH=5/hh
    ctx.fillStyle=`rgb(${r-30},${g-30},${b-10})`
    ctx.fillRect((1-tabW)/2,-tabH,tabW,tabH+0.02)
    ctx.fillStyle='#1a0800'
    ctx.fillRect(0.5-0.04,-tabH+0.015,0.08,0.08*hh/ww*1.5)

    const fontSize=Math.max(8/hh,0.55)
    ctx.fillStyle='rgba(40,20,0,0.88)'; ctx.font=`bold ${fontSize}px monospace`
    ctx.textAlign='center'; ctx.textBaseline='middle'
    const txOff=((seed*17)%3-1)/ww, tyOff=((seed*19)%3-1)/hh
    ctx.fillText(s.value, 0.5+txOff, 0.52+tyOff)

    ctx.restore()

    if (selected) {
      const isSel = (c: typeof CORNERS[number]) => this.devSelStickerCorner===c
      for (const c of CORNERS) {
        const pt=s[c]
        ctx.beginPath(); ctx.arc(pt.x,pt.y,HANDLE_R-1,0,Math.PI*2)
        ctx.fillStyle=isSel(c)?'#ffff00':'#00ccff'
        ctx.fill(); ctx.strokeStyle=isSel(c)?'#996600':'#003344'; ctx.lineWidth=1.5; ctx.stroke()
      }
    }
  }

  // ── Dev HUD ────────────────────────────────────────────────────────
  private renderDevHudOverlay(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.fillStyle='rgba(0,0,0,0.85)'; ctx.fillRect(0,0,W,28)
    ctx.font='bold 12px monospace'; ctx.textAlign='left'
    ctx.fillStyle='#ff4444'; ctx.fillText('◆ DEV',8,18)

    const sm=this.devSubMode
    ctx.fillStyle=sm==='hotzone'?'#00ccff':'#555'; ctx.fillText('[热区]',60,18)
    ctx.fillStyle=sm==='sticker'?'#ffcc33':'#555'; ctx.fillText('[标签]',110,18)
    ctx.fillStyle=sm==='screen' ?'#ff88ff':'#555'; ctx.fillText('[屏幕]',160,18)
    ctx.fillStyle=sm==='sign'   ?'#88ffcc':'#555'; ctx.fillText('[告示]',210,18)
    ctx.fillStyle='#444'; ctx.fillText('S循环  N新增  Del删除',260,18)

    ctx.fillStyle=this.shared.powerRestored?'#00ff88':'#ff6666'
    ctx.fillText(`电源${this.shared.powerRestored?'✓':'✗'}[0]`,W-130,18)
    ctx.fillStyle='#444'; ctx.fillText('[P]输出',W-215,18)

    ctx.fillStyle='rgba(0,0,0,0.9)'; ctx.fillRect(0,H-28,W,28)
    ctx.font='11px monospace'; ctx.textAlign='left'

    if (sm==='screen') {
      const sc=this.devSelScreen
      if (sc) {
        const c=this.devSelCorner
        ctx.fillStyle='#ff88ff'
        ctx.fillText(c
          ? `[屏幕 ${sc.label}] 角:${c.toUpperCase()} (${sc[c].x},${sc[c].y})  |  拖角调透视 · ↑↓←→微调`
          : `[屏幕 ${sc.label}]  拖内部整体移 · Enter编辑名称`, 8, H-9)
      } else { ctx.fillStyle='#666'; ctx.fillText('点击屏幕框选中 · N新增 · Del删除',8,H-9) }
    } else if (sm==='sticker') {
      const s=this.devSelSticker
      if (s) {
        ctx.fillStyle='#ffcc33'
        ctx.fillText(`[标签 #${s.id}] "${s.value}"  |  ${this.devEditing?'[输入中] Enter确认':'拖内部整体移 · 拖角调形 · Enter编辑'}`,8,H-9)
      } else { ctx.fillStyle='#666'; ctx.fillText('点击标签选中 · N新增 · Del删除',8,H-9) }
    } else if (sm==='sign') {
      const sg=this.devSelSign
      if (sg) {
        ctx.fillStyle='#88ffcc'
        ctx.fillText(`[告示 #${sg.id}] "${sg.text}"  x:${sg.x}  y:${sg.y}  w:${sg.w}  h:${sg.h}  |  拖动移动 · 拖右下角缩放 · Enter编辑文字 · Del删除`,8,H-9)
      } else {
        ctx.fillStyle='#555'
        ctx.fillText('点击告示牌选中 · N新增 · Del删除',8,H-9)
      }
    } else {
      const z=this.zones[this.devSelectedIdx]
      ctx.fillStyle='#00ccff'
      ctx.fillText(`[热区] ${z.label}  x:${z.x}  y:${z.y}  w:${z.w}  h:${z.h}   点击其他区域切换 · D退出`,8,H-9)
    }
  }

  private renderDevOverlayHotzone(ctx: CanvasRenderingContext2D, z: HotZone, idx: number, H: number) {
    const isSelected=idx===this.devSelectedIdx
    const color=isSelected?'#00ccff':'#ff8800'
    ctx.fillStyle=isSelected?'rgba(0,200,255,0.12)':'rgba(255,136,0,0.08)'
    ctx.fillRect(z.x,z.y,z.w,z.h)
    ctx.strokeStyle=color; ctx.lineWidth=isSelected?2:1; ctx.setLineDash([])
    ctx.strokeRect(z.x,z.y,z.w,z.h)
    ctx.fillStyle=isSelected?'rgba(0,50,80,0.85)':'rgba(60,30,0,0.8)'
    ctx.fillRect(z.x+2,z.y+2,120,18)
    ctx.fillStyle=color; ctx.font='bold 11px monospace'
    ctx.fillText(z.label,z.x+6,z.y+15)
    if (isSelected) {
      const handles=[
        {id:'tl',cx:z.x,      cy:z.y},
        {id:'tr',cx:z.x+z.w,  cy:z.y},
        {id:'bl',cx:z.x,      cy:z.y+z.h},
        {id:'br',cx:z.x+z.w,  cy:z.y+z.h},
      ]
      for (const h of handles) {
        ctx.fillStyle=this.devDragging===h.id?'#ffffff':'#00ccff'
        ctx.fillRect(h.cx-6,h.cy-6,12,12)
        ctx.strokeStyle='#003344'; ctx.lineWidth=1; ctx.strokeRect(h.cx-6,h.cy-6,12,12)
      }
    }
  }

  // ── 告示牌渲染 ────────────────────────────────────────────────────
  private renderSignBoard(ctx: CanvasRenderingContext2D, sg: SignBoard, selected: boolean) {
    if (sg.style === 'metal') {
      this.renderSignMetal(ctx, sg, selected)
    } else {
      this.renderSignWood(ctx, sg, selected)
    }
    this.renderSignOverlay(ctx, sg, selected)
  }

  // 金属铭牌——配电间风格，锈蚀做旧
  private renderSignMetal(ctx: CanvasRenderingContext2D, sg: SignBoard, selected: boolean) {
    const { x, y, w, h } = sg
    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(x+3, y+3, w, h)

    // 金属底板（暗灰带锈）
    const bg = ctx.createLinearGradient(x, y, x+w, y+h)
    bg.addColorStop(0,   '#3a3530')
    bg.addColorStop(0.4, '#46413a')
    bg.addColorStop(0.7, '#3d3830')
    bg.addColorStop(1,   '#2e2a24')
    ctx.fillStyle = bg
    ctx.fillRect(x, y, w, h)

    // 锈迹斑点（确定性随机）
    ctx.fillStyle = 'rgba(120,60,10,0.18)'
    const seed = sg.id * 317
    for (let i = 0; i < 8; i++) {
      const rx = x + ((seed*i*31)%w)
      const ry = y + ((seed*i*17)%h)
      ctx.fillRect(rx, ry, 2+((seed*i)%4), 1+((seed*i)%3))
    }

    // 警戒色边条（顶部和底部各一条细黑黄纹）
    const stripeH = 4
    const stripes = 6
    const sw = w / stripes
    ctx.save()
    ctx.beginPath(); ctx.rect(x, y, w, stripeH); ctx.clip()
    for (let i = 0; i < stripes*2; i++) {
      ctx.fillStyle = i%2===0 ? 'rgba(180,130,0,0.55)' : 'rgba(0,0,0,0.55)'
      ctx.fillRect(x + i*sw/2 - stripeH, y, sw/2+stripeH, stripeH)
    }
    ctx.restore()
    ctx.save()
    ctx.beginPath(); ctx.rect(x, y+h-stripeH, w, stripeH); ctx.clip()
    for (let i = 0; i < stripes*2; i++) {
      ctx.fillStyle = i%2===0 ? 'rgba(180,130,0,0.55)' : 'rgba(0,0,0,0.55)'
      ctx.fillRect(x + i*sw/2 - stripeH, y+h-stripeH, sw/2+stripeH, stripeH)
    }
    ctx.restore()

    // 螺丝钉（四角）
    for (const [nx,ny] of [[x+5,y+8],[x+w-5,y+8],[x+5,y+h-8],[x+w-5,y+h-8]] as const) {
      ctx.fillStyle = '#5a5040'; ctx.beginPath(); ctx.arc(nx,ny,4,0,Math.PI*2); ctx.fill()
      ctx.fillStyle = '#2a2520'; ctx.beginPath(); ctx.arc(nx,ny,3,0,Math.PI*2); ctx.fill()
      ctx.fillStyle = 'rgba(200,180,100,0.2)'; ctx.fillRect(nx-3,ny-0.5,6,1)
      ctx.fillRect(nx-0.5,ny-3,1,6)
    }

    // 外框（轻微浮雕）
    ctx.strokeStyle = 'rgba(80,70,55,0.8)'; ctx.lineWidth=1; ctx.strokeRect(x,y,w,h)
    ctx.strokeStyle = 'rgba(100,90,70,0.4)'; ctx.lineWidth=1; ctx.strokeRect(x+1,y+1,w-2,h-2)

    // 文字：蜡黄印刷体，做旧褪色
    this.drawSignText(ctx, sg, '#b8a060', 0.85)
  }

  // 木质告示牌——Staff Only 风格，粗犷手写
  private renderSignWood(ctx: CanvasRenderingContext2D, sg: SignBoard, selected: boolean) {
    const { x, y, w, h } = sg
    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(x+3, y+4, w, h)

    // 木板底色（深棕）
    const bg = ctx.createLinearGradient(x, y, x, y+h)
    bg.addColorStop(0,   '#2c1508')
    bg.addColorStop(0.25,'#3a1c0a')
    bg.addColorStop(0.5, '#321a09')
    bg.addColorStop(0.75,'#2e1808')
    bg.addColorStop(1,   '#1e0e05')
    ctx.fillStyle = bg
    ctx.fillRect(x, y, w, h)

    // 木纹（竖向深浅条纹）
    const seed = sg.id * 211
    for (let i = 0; i < w; i += 3 + (seed*i)%5) {
      const alpha = 0.04 + ((seed*(i+1)*7)%12)*0.01
      ctx.fillStyle = `rgba(0,0,0,${alpha})`
      ctx.fillRect(x+i, y, 1+(seed*i)%2, h)
    }

    // 横向裂纹（1-2条）
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth=0.5
    ctx.beginPath()
    ctx.moveTo(x+8, y+h*0.35)
    ctx.lineTo(x+w*0.6, y+h*0.37)
    ctx.stroke()

    // 粗糙边缘（像素风不规则边）
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    ctx.fillRect(x, y, w, 2)
    ctx.fillRect(x, y+h-2, w, 2)

    // 钉痕（上下各两颗粗钉）
    for (const [nx,ny] of [[x+8,y+5],[x+w-8,y+5],[x+8,y+h-5],[x+w-8,y+h-5]] as const) {
      ctx.fillStyle = '#1a0d04'
      ctx.fillRect(nx-2, ny-2, 5, 5)
      ctx.fillStyle = '#3d2008'
      ctx.fillRect(nx-1, ny-1, 3, 3)
    }

    // 外框（深色木边）
    ctx.strokeStyle = '#170a03'; ctx.lineWidth=2; ctx.strokeRect(x,y,w,h)
    ctx.strokeStyle = 'rgba(80,40,10,0.4)'; ctx.lineWidth=1; ctx.strokeRect(x+2,y+2,w-4,h-4)

    // 做旧污迹
    ctx.fillStyle = 'rgba(0,0,0,0.1)'
    ctx.fillRect(x, y+h-8, w, 8)

    // 文字：奶白做旧，轻微磨损
    this.drawSignText(ctx, sg, '#c8b898', 0.78)
  }

  // 共用文字绘制（无发光，做旧质感）
  private drawSignText(ctx: CanvasRenderingContext2D, sg: SignBoard, color: string, alpha: number) {
    const { x, y, w, h } = sg
    const lines = sg.text.split('\n')
    const lineH = Math.min(h / (lines.length + 0.8), 24)
    const fontSize = Math.max(9, Math.round(lineH * 0.65))
    const totalH = lines.length * lineH
    const startY = y + h/2 - totalH/2 + lineH/2

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.font = `bold ${fontSize}px monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (let i = 0; i < lines.length; i++) {
      const cy = startY + i * lineH
      // 单像素压印阴影（凿刻感）
      ctx.fillStyle = 'rgba(0,0,0,0.6)'
      ctx.fillText(lines[i], x + w/2 + 1, cy + 1)
      // 主体文字
      ctx.fillStyle = color
      ctx.fillText(lines[i], x + w/2, cy)
    }
    ctx.restore()
  }

  // 选中框和编辑提示（两种材质共用）
  private renderSignOverlay(ctx: CanvasRenderingContext2D, sg: SignBoard, selected: boolean) {
    const { x, y, w, h } = sg
    if (!selected) return

    // 虚线外框
    ctx.strokeStyle = '#00ffcc'; ctx.lineWidth = 2
    ctx.setLineDash([4,3]); ctx.strokeRect(x-1,y-1,w+2,h+2); ctx.setLineDash([])

    // 四角拖拽手柄
    const corners = [
      { id:'tl', cx:x,   cy:y   },
      { id:'tr', cx:x+w, cy:y   },
      { id:'bl', cx:x,   cy:y+h },
      { id:'br', cx:x+w, cy:y+h },
    ]
    for (const c of corners) {
      const isActive = this.devSignHandle === c.id
      ctx.fillStyle = isActive ? '#ffffff' : '#00ffcc'
      ctx.fillRect(c.cx-5, c.cy-5, 10, 10)
      ctx.strokeStyle = '#003322'; ctx.lineWidth=1
      ctx.strokeRect(c.cx-5, c.cy-5, 10, 10)
    }

    // 编辑中提示
    if (this.devEditing) {
      ctx.fillStyle='rgba(0,255,200,0.12)'; ctx.fillRect(x,y,w,h)
      ctx.fillStyle='#00ffcc'; ctx.font='9px monospace'
      ctx.textAlign='center'; ctx.fillText('编辑中 Enter确认', x+w/2, y-8); ctx.textAlign='left'
    }
  }

  // ── 工具 ──────────────────────────────────────────────────────────
  private hitSticker(mx: number, my: number): StickerQuad | null {
    return this.stickers.find(s => {
      const xs = [s.tl.x, s.tr.x, s.br.x, s.bl.x]
      const ys = [s.tl.y, s.tr.y, s.br.y, s.bl.y]
      return mx >= Math.min(...xs) - 4 && mx <= Math.max(...xs) + 4
          && my >= Math.min(...ys) - 4 && my <= Math.max(...ys) + 4
    }) ?? null
  }
  private hitScreen(mx: number, my: number): ScreenQuad | null {
    return this.screens.find(sc => pointInQuad(mx,my,sc.tl,sc.tr,sc.br,sc.bl)) ?? null
  }
  private logSticker(s: StickerQuad) {
    const {tl,tr,br,bl}=s
    console.log(`%c[标签 #${s.id} "${s.value}"] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#ffcc33;font-weight:bold')
  }
  private logSign(sg: SignBoard) {
    console.log(`%c[告示 #${sg.id}] "${sg.text}"  x:${sg.x}  y:${sg.y}  w:${sg.w}  h:${sg.h}`, 'color:#88ffcc;font-weight:bold')
  }

  private logScreen(sc: ScreenQuad) {
    const {tl,tr,br,bl}=sc
    console.log(`%c[屏幕 ${sc.label}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#ff88ff;font-weight:bold')
  }
  private printAll() {
    console.log('%c=== 粘回 src/data/lobbyCoords.ts ===', 'color:#00ffff;font-weight:bold')
    console.log('%cexport const LOBBY_STICKERS: StickerQuad[] = [', 'color:#ffcc33')
    for (const s of this.stickers) {
      const {tl,tr,br,bl}=s
      console.log(`%c  { id:${s.id}, value:'${s.value}', tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#ffcc33')
    }
    console.log('%c]', 'color:#ffcc33')
    console.log('%cexport const LOBBY_SCREENS: ScreenQuad[] = [', 'color:#ff88ff')
    for (const sc of this.screens) {
      const {tl,tr,br,bl}=sc
      console.log(`%c  { id:${sc.id}, label:'${sc.label}', tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#ff88ff')
    }
    console.log('%c]', 'color:#ff88ff')
    console.log('%cexport const LOBBY_SIGNS: SignBoard[] = [', 'color:#88ffcc')
    for (const sg of this.signs) {
      console.log(`%c  { id:${sg.id}, text:'${sg.text}', x:${sg.x}, y:${sg.y}, w:${sg.w}, h:${sg.h} },`, 'color:#88ffcc')
    }
    console.log('%c]', 'color:#88ffcc')
  }
}

// ── 模块级工具 ────────────────────────────────────────────────────────

function ptDist(ax:number,ay:number,bx:number,by:number){
  return Math.sqrt((ax-bx)**2+(ay-by)**2)
}
function pointInQuad(px:number,py:number,a:Pt,b:Pt,c:Pt,d:Pt):boolean{
  const s1=cross(a,b,px,py),s2=cross(b,c,px,py),s3=cross(c,d,px,py),s4=cross(d,a,px,py)
  return (s1>=0&&s2>=0&&s3>=0&&s4>=0)||(s1<=0&&s2<=0&&s3<=0&&s4<=0)
}
function cross(a:Pt,b:Pt,px:number,py:number){
  return (b.x-a.x)*(py-a.y)-(b.y-a.y)*(px-a.x)
}
function nextId(ids:number[]){ return ids.length===0?1:Math.max(...ids)+1 }
