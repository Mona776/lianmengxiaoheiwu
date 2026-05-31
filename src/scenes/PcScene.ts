import { AssetLoader } from '../engine/AssetLoader'
import { MouseInput } from '../engine/InputManager'
import type { SharedState, Pt, StickerQuad, ScreenQuad } from '../types'
import { PC_STICKERS, PC_SCREENS } from '../data/pcCoords'

type ToastPhase = 'hidden' | 'fade-in' | 'visible' | 'fade-out'
type DevSubMode = 'sticker' | 'screen'

const HANDLE_R = 7

export class PcScene {
  private pulseT = 0
  private crtT    = 0   // CRT 动画时钟
  private hoveringBack = false

  // Toast
  private toastPhase: ToastPhase = 'hidden'
  private toastT = 0
  private toastAlpha = 0
  private readonly FADE_IN  = 0.4
  private readonly VISIBLE  = 2.0
  private readonly FADE_OUT = 0.7

  get powerRestored() { return this.shared.powerRestored }
  set powerRestored(v: boolean) { this.shared.powerRestored = v }

  // 坐标数据从 src/data/pcCoords.ts 加载，调整后按 P 输出再粘回那个文件
  stickers: StickerQuad[] = PC_STICKERS.map(s => ({...s}))
  screens:  ScreenQuad[]  = PC_SCREENS.map(s => ({...s}))

  // ── Dev 模式 ──────────────────────────────────────────────────────
  devMode = false
  private devSubMode: DevSubMode = 'sticker'

  // 标签编辑
  private devSelSticker: StickerQuad | null = null
  private devSelStickerCorner: 'tl'|'tr'|'br'|'bl'|null = null
  private devStickerDragging = false
  private devStickerDragOffX = 0
  private devStickerDragOffY = 0
  private devEditing = false

  // 屏幕编辑
  private devSelScreen: ScreenQuad | null = null
  private devSelCorner: 'tl'|'tr'|'br'|'bl'|null = null
  private devScrDragging = false
  private devScrDragOffX = 0
  private devScrDragOffY = 0

  private readonly ARROW_X = 1215
  private readonly ARROW_Y = 360

  constructor(private loader: AssetLoader, private bgSrc: string, private shared: SharedState) {}

  // ── 主循环 ────────────────────────────────────────────────────────
  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    this.crtT   += dt
    this.hoveringBack = this.isArrowHit(mx, my)

    if (this.toastPhase === 'fade-in') {
      this.toastT += dt
      this.toastAlpha = Math.min(this.toastT / this.FADE_IN, 1)
      if (this.toastT >= this.FADE_IN) { this.toastPhase = 'visible'; this.toastT = 0 }
    } else if (this.toastPhase === 'visible') {
      this.toastT += dt; this.toastAlpha = 1
      if (this.toastT >= this.VISIBLE) { this.toastPhase = 'fade-out'; this.toastT = 0 }
    } else if (this.toastPhase === 'fade-out') {
      this.toastT += dt
      this.toastAlpha = Math.max(1 - this.toastT / this.FADE_OUT, 0)
      if (this.toastT >= this.FADE_OUT) { this.toastPhase = 'hidden'; this.toastAlpha = 0 }
    }
  }

  // 给 main.ts move 事件用——纯查询，无副作用
  isHoverable(x: number, y: number): boolean {
    return this.isArrowHit(x, y) || !!this.hitScreen(x, y)
  }

  handleClick(x: number, y: number): string | null {
    if (this.isArrowHit(x, y)) return 'go-lobby'
    if (this.devMode) return null
    if (this.hitScreen(x, y)) {
      if (this.powerRestored) {
        return 'open-pc-desktop'  // 电源开启 → 打开桌面 UI
      } else {
        this.triggerToast()       // 电源关闭 → 显示无法开机提示
      }
    }
    return null
  }

  // ── Dev Mouse ─────────────────────────────────────────────────────
  handleDevMouse(e: MouseInput) {
    if (!this.devMode) return
    if (this.devSubMode === 'screen') this.handleDevMouseScreen(e)
    else this.handleDevMouseSticker(e)
  }

  private handleDevMouseSticker(e: MouseInput) {
    if (e.type === 'down') {
      this.devEditing = false
      // 检查已选标签的角点
      if (this.devSelSticker) {
        for (const c of CORNERS) {
          const pt = this.devSelSticker[c]
          if (ptDist(e.x, e.y, pt.x, pt.y) <= HANDLE_R + 4) {
            this.devSelStickerCorner = c
            this.devStickerDragging = true
            return
          }
        }
      }
      // 选中标签整体
      const hit = this.hitSticker(e.x, e.y)
      if (hit) {
        this.devSelSticker = hit
        this.devSelStickerCorner = null
        this.devStickerDragging = true
        this.devStickerDragOffX = e.x
        this.devStickerDragOffY = e.y
      } else {
        this.devSelSticker = null
        this.devSelStickerCorner = null
      }
    }

    if (e.type === 'move' && this.devStickerDragging && this.devSelSticker) {
      const s = this.devSelSticker
      if (this.devSelStickerCorner) {
        s[this.devSelStickerCorner] = { x: Math.round(e.x), y: Math.round(e.y) }
      } else {
        const dx = Math.round(e.x - this.devStickerDragOffX)
        const dy = Math.round(e.y - this.devStickerDragOffY)
        this.devStickerDragOffX = e.x
        this.devStickerDragOffY = e.y
        for (const c of CORNERS) s[c] = { x: s[c].x + dx, y: s[c].y + dy }
      }
    }

    if (e.type === 'up') {
      this.devStickerDragging = false
      if (this.devSelSticker) this.logSticker(this.devSelSticker)
    }
  }

  private handleDevMouseScreen(e: MouseInput) {
    if (e.type === 'down') {
      this.devScrDragging = false
      this.devSelCorner = null
      // 检查已选屏幕的角点
      if (this.devSelScreen) {
        for (const c of CORNERS) {
          const pt = this.devSelScreen[c]
          if (ptDist(e.x, e.y, pt.x, pt.y) <= HANDLE_R + 4) {
            this.devSelCorner = c
            this.devScrDragging = true
            return
          }
        }
      }
      // 选中屏幕整体
      const hit = this.hitScreen(e.x, e.y)
      if (hit) {
        this.devSelScreen = hit
        this.devSelCorner = null
        this.devScrDragging = true
        this.devScrDragOffX = e.x
        this.devScrDragOffY = e.y
      } else {
        this.devSelScreen = null
      }
    }

    if (e.type === 'move' && this.devScrDragging && this.devSelScreen) {
      const sc = this.devSelScreen
      if (this.devSelCorner) {
        sc[this.devSelCorner] = { x: Math.round(e.x), y: Math.round(e.y) }
      } else {
        const dx = Math.round(e.x - this.devScrDragOffX)
        const dy = Math.round(e.y - this.devScrDragOffY)
        this.devScrDragOffX = e.x
        this.devScrDragOffY = e.y
        for (const c of CORNERS) sc[c] = { x: sc[c].x + dx, y: sc[c].y + dy }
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

    // 电源切换
    if (key === '0') {
      this.powerRestored = !this.powerRestored
      console.log(`%c[电源] ${this.powerRestored ? '✓' : '✗'}`, `color:${this.powerRestored ? '#00ff88' : '#ff6666'};font-weight:bold`)
      return
    }
    // 子模式切换
    if (key === 's' || key === 'S') {
      this.devSubMode = this.devSubMode === 'sticker' ? 'screen' : 'sticker'
      this.devSelSticker = null; this.devSelScreen = null; this.devSelStickerCorner = null; this.devSelCorner = null
      return
    }
    // 输出坐标
    if (key === 'p' || key === 'P') {
      this.printAll()
      return
    }

    if (this.devSubMode === 'screen') {
      // 新增屏幕
      if (key === 'n' || key === 'N') {
        const id = nextId(this.screens.map(s => s.id))
        const sc: ScreenQuad = { id, label: '??',
          tl:{x:500,y:200}, tr:{x:600,y:200}, br:{x:600,y:260}, bl:{x:500,y:260} }
        this.screens.push(sc)
        this.devSelScreen = sc
        console.log(`%c[屏幕 #${id}] 已添加`, 'color:#ff88ff')
        return
      }
      // 删除选中屏幕
      if ((key === 'Delete' || key === 'Backspace') && this.devSelScreen) {
        this.screens = this.screens.filter(s => s.id !== this.devSelScreen!.id)
        console.log(`%c[屏幕 #${this.devSelScreen.id}] 已删除`, 'color:#ff4444')
        this.devSelScreen = null
        return
      }
      // 方向键微调
      if (this.devSelScreen) {
        const sc = this.devSelScreen
        const targets = this.devSelCorner ? [this.devSelCorner] : CORNERS
        const dx = key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
        const dy = key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
        if (dx||dy) { for (const c of targets) sc[c]={x:sc[c].x+dx,y:sc[c].y+dy}; this.logScreen(sc) }
        // 编辑标签名
        if (key === 'Enter') { this.devEditing = !this.devEditing; return }
        if (this.devEditing) {
          if (key === 'Backspace') sc.label = sc.label.slice(0,-1)
          else if (key.length===1) sc.label += key
        }
      }
      return
    }

    // 标签子模式
    // 新增标签
    if (key === 'n' || key === 'N') {
      const id = nextId(this.stickers.map(s => s.id))
      const st: StickerQuad = { id, value: '00',
        tl:{x:382,y:190}, tr:{x:418,y:190}, br:{x:418,y:212}, bl:{x:382,y:212} }
      this.stickers.push(st)
      this.devSelSticker = st
      console.log(`%c[标签 #${id}] 已添加`, 'color:#ffcc33')
      return
    }
    // 删除选中标签
    if ((key === 'Delete' || key === 'Backspace') && this.devSelSticker && !this.devEditing) {
      this.stickers = this.stickers.filter(s => s.id !== this.devSelSticker!.id)
      console.log(`%c[标签 #${this.devSelSticker.id}] 已删除`, 'color:#ff4444')
      this.devSelSticker = null
      return
    }

    if (!this.devSelSticker) return
    const s = this.devSelSticker

    if (key === 'Enter') { this.devEditing = !this.devEditing; return }
    if (this.devEditing) {
      if (key === 'Backspace') s.value = s.value.slice(0,-1)
      else if (key.length===1) s.value += key
      return
    }

    const targets = this.devSelStickerCorner ? [this.devSelStickerCorner] : CORNERS
    const dx = key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
    const dy = key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
    if (dx||dy) { for (const c of targets) s[c]={x:s[c].x+dx,y:s[c].y+dy}; this.logSticker(s) }
  }

  // ── Render ────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    this.renderScreens(ctx)

    for (const s of this.stickers) {
      const isSel = this.devMode && this.devSubMode==='sticker' && this.devSelSticker?.id===s.id
      this.renderStickerQuad(ctx, s, isSel)
    }

    this.renderReturnArrow(ctx)
    if (this.toastAlpha > 0) this.renderToast(ctx, W, H)
    if (this.devMode) this.renderDevHud(ctx, W, H)

    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H - 22, 300, 22)
    ctx.fillStyle = '#888'
    ctx.font = '11px monospace'
    ctx.textAlign = 'left'
    ctx.fillText('ESC / 点击箭头 返回大厅', 8, H - 6)
  }

  // ── 屏幕渲染（CRT 效果）──────────────────────────────────────────
  private renderScreens(ctx: CanvasRenderingContext2D) {
    // CRT 动画参数
    const scanOffset = (this.crtT * 28) % 6
    const flicker = 0.82 + Math.sin(this.crtT * 11.3) * 0.09 + Math.sin(this.crtT * 37.7) * 0.04

    for (const sc of this.screens) {
      const { tl, tr, br, bl } = sc
      const selected = this.devMode && this.devSubMode==='screen' && this.devSelScreen?.id===sc.id

      // 四边形路径
      const drawPath = () => {
        ctx.beginPath()
        ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y)
        ctx.lineTo(br.x, br.y); ctx.lineTo(bl.x, bl.y)
        ctx.closePath()
      }

      if (this.powerRestored) {
        const cx = (tl.x+tr.x+br.x+bl.x)/4
        const cy = (tl.y+tr.y+br.y+bl.y)/4
        const r  = Math.max(
          ptDist(cx,cy,tl.x,tl.y), ptDist(cx,cy,br.x,br.y),
          ptDist(cx,cy,tr.x,tr.y), ptDist(cx,cy,bl.x,bl.y),
        ) * 1.1

        // bounding box for gradient fills
        const minX = Math.min(tl.x,tr.x,br.x,bl.x)-8
        const minY = Math.min(tl.y,tr.y,br.y,bl.y)-8
        const maxX = Math.max(tl.x,tr.x,br.x,bl.x)+8
        const maxY = Math.max(tl.y,tr.y,br.y,bl.y)+8

        ctx.save()
        drawPath(); ctx.clip()

        // 1. 非常淡的蓝白底色
        ctx.fillStyle = `rgba(160,210,255,${0.08 * flicker})`
        ctx.fillRect(minX, minY, maxX-minX, maxY-minY)

        // 2. 中心发光 — 辐射渐变
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        glow.addColorStop(0,   `rgba(200,235,255,${0.22 * flicker})`)
        glow.addColorStop(0.45,`rgba(170,220,255,${0.10 * flicker})`)
        glow.addColorStop(1,   'rgba(100,160,220,0)')
        ctx.fillStyle = glow
        ctx.fillRect(minX, minY, maxX-minX, maxY-minY)

        // 3. 边缘暗晕（vignette）— 反向渐变
        const vig = ctx.createRadialGradient(cx, cy, r*0.25, cx, cy, r)
        vig.addColorStop(0, 'rgba(0,5,20,0)')
        vig.addColorStop(1, 'rgba(0,5,20,0.30)')
        ctx.fillStyle = vig
        ctx.fillRect(minX, minY, maxX-minX, maxY-minY)

        // 4. 滚动扫描线
        ctx.fillStyle = `rgba(0,15,40,${0.10 * flicker})`
        for (let y = minY - 6 + scanOffset; y < maxY + 6; y += 6) {
          ctx.fillRect(minX, y, maxX-minX, 2)
        }

        ctx.restore()
      }

      // Dev 模式轮廓 + 角点手柄
      if (this.devMode) {
        drawPath()
        ctx.strokeStyle = selected ? '#ff88ff' : 'rgba(0,255,200,0.65)'
        ctx.lineWidth = selected ? 2 : 1
        ctx.setLineDash(selected ? [] : [4,3])
        ctx.stroke()
        ctx.setLineDash([])

        ctx.fillStyle = selected ? '#ff88ff' : 'rgba(0,255,200,0.8)'
        ctx.font = '10px monospace'
        ctx.textAlign = 'left'
        ctx.fillText(sc.label, tl.x+3, tl.y+12)

        for (const c of CORNERS) {
          const pt = sc[c]
          const isSelCorner = selected && this.devSelCorner===c
          ctx.beginPath(); ctx.arc(pt.x, pt.y, HANDLE_R, 0, Math.PI*2)
          ctx.fillStyle = isSelCorner ? '#ffff00' : selected ? '#ff88ff' : 'rgba(0,255,200,0.45)'
          ctx.fill()
          ctx.strokeStyle = isSelCorner ? '#996600' : '#002211'
          ctx.lineWidth = 1.5; ctx.stroke()
        }
      }
    }
  }

  // ── 座位号标签（四边形 + 仿射变换内容）──────────────────────────
  private renderStickerQuad(ctx: CanvasRenderingContext2D, s: StickerQuad, selected: boolean) {
    const { tl, tr, bl } = s
    const seed = s.id * 137
    const r = 200 + (seed % 18)
    const g = 168 + ((seed * 3) % 18)
    const b = 60  + ((seed * 7) % 20)

    // 仿射变换矩阵：单位正方形 → 四边形（tl=原点, tr=x轴端点, bl=y轴端点）
    const ax = tr.x - tl.x, ay = tr.y - tl.y  // x 轴
    const bx = bl.x - tl.x, by = bl.y - tl.y  // y 轴
    const ww = Math.sqrt(ax*ax + ay*ay)         // 标签宽度（像素）
    const hh = Math.sqrt(bx*bx + by*by)         // 标签高度（像素）

    ctx.save()
    ctx.setTransform(ax, ay, bx, by, tl.x, tl.y)
    // 现在 [0,1]×[0,1] 就是标签内部

    // 主体
    ctx.fillStyle = `rgb(${r},${g},${b})`
    ctx.fillRect(0, 0, 1, 1)

    // 做旧边缘
    const e = Math.min(3/hh, 0.18)  // 边缘宽度（单位空间）
    ctx.fillStyle = 'rgba(80,40,0,0.18)'
    ctx.fillRect(0, 0,   1,  e)   // 上
    ctx.fillRect(0, 1-e, 1,  e)   // 下
    ctx.fillRect(0, 0,   e,  1)   // 左
    ctx.fillRect(1-e, 0, e,  1)   // 右

    // 做旧斑点（确定性随机）
    ctx.fillStyle = 'rgba(60,30,0,0.20)'
    const spots = [
      [(seed%7-3)/ww, ((seed*3)%5-2)/hh],
      [((seed*5)%9-4)/ww, ((seed*7)%5-2)/hh],
    ]
    for (const [sx, sy] of spots) {
      ctx.fillRect(0.5+sx, 0.5+sy, 2/ww, 1/hh)
    }

    // 折痕
    ctx.strokeStyle = `rgba(${r-40},${g-40},${b-10},0.28)`
    ctx.lineWidth = 0.5/ww
    ctx.setLineDash([])
    ctx.beginPath(); ctx.moveTo(0.05, 0.9); ctx.lineTo(0.2, 0.1); ctx.stroke()

    // 外框
    ctx.strokeStyle = selected ? '#00ccff' : `rgba(${r-60},${g-60},0,0.9)`
    ctx.lineWidth = selected ? 2.5/ww : 1/ww
    ctx.strokeRect(0, 0, 1, 1)

    // 挂耳（在单位空间上方）
    const tabW = 0.28
    const tabH = 5/hh
    ctx.fillStyle = `rgb(${r-30},${g-30},${b-10})`
    ctx.fillRect((1-tabW)/2, -tabH, tabW, tabH+0.02)
    ctx.fillStyle = '#1a0800'
    const holeS = 0.08
    ctx.fillRect(0.5-holeS/2, -tabH+0.015, holeS, holeS*hh/ww*1.5)

    // 文字（字号按标签高度比例）
    const fontSize = Math.max(8/hh, 0.55)   // 单位空间字号
    ctx.fillStyle = 'rgba(40,20,0,0.88)'
    ctx.font = `bold ${fontSize}px monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const txOff = ((seed*17)%3-1)/ww
    const tyOff = ((seed*19)%3-1)/hh
    ctx.fillText(s.value, 0.5+txOff, 0.52+tyOff)

    // 编辑光标
    if (selected && this.devEditing) {
      const tw = ctx.measureText(s.value).width/2 + 1/ww
      ctx.fillStyle = '#ff4444'
      ctx.fillRect(0.5+tw, 0.5-fontSize/2, 1.5/ww, fontSize)
    }

    ctx.restore()

    // 角点手柄（世界空间，避免被变换变形）
    if (selected) {
      for (const c of CORNERS) {
        const pt = s[c]
        const isSelCorner = this.devSelStickerCorner === c
        ctx.beginPath(); ctx.arc(pt.x, pt.y, HANDLE_R-1, 0, Math.PI*2)
        ctx.fillStyle = isSelCorner ? '#ffff00' : '#00ccff'
        ctx.fill()
        ctx.strokeStyle = isSelCorner ? '#996600' : '#003344'
        ctx.lineWidth = 1.5; ctx.stroke()
      }
    }
  }

  // ── Toast ──────────────────────────────────────────────────────────
  private renderToast(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const msg = '无法开机，电源似乎有点问题....'
    const boxW = 500, boxH = 52
    const bx = (W-boxW)/2, by = H/2-boxH/2
    ctx.save()
    ctx.globalAlpha = this.toastAlpha
    ctx.fillStyle = 'rgba(10,5,2,0.92)'; ctx.fillRect(bx, by, boxW, boxH)
    ctx.strokeStyle = '#8B6914'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, boxW, boxH)
    ctx.strokeStyle = 'rgba(255,204,51,0.25)'; ctx.lineWidth = 1
    ctx.strokeRect(bx+3, by+3, boxW-6, boxH-6)
    ctx.fillStyle = '#e8d5a0'; ctx.font = 'bold 18px monospace'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(msg, W/2, by+boxH/2)
    ctx.restore()
  }

  // ── Dev HUD ────────────────────────────────────────────────────────
  private renderDevHud(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 0, W, 28)
    ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left'
    ctx.fillStyle = '#ff4444'; ctx.fillText('◆ DEV', 8, 18)

    const sm = this.devSubMode
    ctx.fillStyle = sm==='sticker' ? '#ffcc33' : '#555'; ctx.fillText('[标签]', 60, 18)
    ctx.fillStyle = sm==='screen'  ? '#ff88ff' : '#555'; ctx.fillText('[屏幕]', 110, 18)
    ctx.fillStyle = '#444'; ctx.fillText('S切换  N新增  Del删除', 162, 18)

    ctx.fillStyle = this.powerRestored ? '#00ff88' : '#ff6666'
    ctx.fillText(`电源${this.powerRestored?'✓':'✗'}[0]`, W-130, 18)
    ctx.fillStyle = '#444'; ctx.fillText('[P]输出', W-215, 18)

    ctx.fillStyle = 'rgba(0,0,0,0.9)'; ctx.fillRect(0, H-28, W, 28)
    ctx.font = '11px monospace'; ctx.textAlign = 'left'

    if (sm === 'screen') {
      const sc = this.devSelScreen
      if (sc) {
        const c = this.devSelCorner
        ctx.fillStyle = '#ff88ff'
        if (c) {
          const pt = sc[c]
          ctx.fillText(`[屏幕 ${sc.label}] 角:${c.toUpperCase()} (${pt.x},${pt.y})  |  拖角调透视 · ↑↓←→微调 · Enter编辑名称`, 8, H-9)
        } else {
          const {tl,tr,br,bl}=sc
          ctx.fillText(`[屏幕 ${sc.label}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})  |  拖内部整体移`, 8, H-9)
        }
      } else {
        ctx.fillStyle = '#555'
        ctx.fillText('点击屏幕框选中 · N新增 · Del删除 · S切回标签', 8, H-9)
      }
    } else {
      const s = this.devSelSticker
      if (s) {
        const c = this.devSelStickerCorner
        const mode = this.devEditing ? '[输入中] Enter确认' : '拖内部整体移 · 拖角点调形 · Enter编辑值'
        ctx.fillStyle = '#ffcc33'
        const info = c ? `角:${c.toUpperCase()} (${s[c].x},${s[c].y})` : `"${s.value}"`
        ctx.fillText(`[标签 #${s.id}] ${info}  |  ${mode}`, 8, H-9)
      } else {
        ctx.fillStyle = '#555'
        ctx.fillText('点击标签选中 · N新增 · Del删除 · S切换屏幕', 8, H-9)
      }
    }
  }

  // ── 工具方法 ──────────────────────────────────────────────────────
  private triggerToast() {
    this.toastPhase = 'fade-in'; this.toastT = 0; this.toastAlpha = 0
  }

  private hitSticker(mx: number, my: number): StickerQuad | null {
    return this.stickers.find(s => {
      const xs = [s.tl.x, s.tr.x, s.br.x, s.bl.x]
      const ys = [s.tl.y, s.tr.y, s.br.y, s.bl.y]
      return mx >= Math.min(...xs) - 4 && mx <= Math.max(...xs) + 4
          && my >= Math.min(...ys) - 4 && my <= Math.max(...ys) + 4
    }) ?? null
  }

  private hitScreen(mx: number, my: number): ScreenQuad | null {
    return this.screens.find(sc => pointInQuad(mx, my, sc.tl, sc.tr, sc.br, sc.bl)) ?? null
  }

  private logSticker(s: StickerQuad) {
    const {tl,tr,br,bl}=s
    console.log(`%c[标签 #${s.id} "${s.value}"] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#ffcc33;font-weight:bold')
  }

  private logScreen(sc: ScreenQuad) {
    const {tl,tr,br,bl}=sc
    console.log(`%c[屏幕 ${sc.label}] tl(${tl.x},${tl.y}) tr(${tr.x},${tr.y}) br(${br.x},${br.y}) bl(${bl.x},${bl.y})`, 'color:#ff88ff;font-weight:bold')
  }

  private printAll() {
    console.log('%c=== 粘回 src/data/pcCoords.ts ===', 'color:#00ffff;font-weight:bold')
    console.log('%cexport const PC_STICKERS: StickerQuad[] = [', 'color:#ffcc33')
    for (const s of this.stickers) {
      const {tl,tr,br,bl}=s
      console.log(`%c  { id:${s.id}, value:'${s.value}', tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#ffcc33')
    }
    console.log('%c]', 'color:#ffcc33')
    console.log('%cexport const PC_SCREENS: ScreenQuad[] = [', 'color:#ff88ff')
    for (const sc of this.screens) {
      const {tl,tr,br,bl}=sc
      console.log(`%c  { id:${sc.id}, label:'${sc.label}', tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} },`, 'color:#ff88ff')
    }
    console.log('%c]', 'color:#ff88ff')
  }

  private isArrowHit(x: number, y: number) {
    return x >= this.ARROW_X-10 && x <= this.ARROW_X+56
        && y >= this.ARROW_Y-36 && y <= this.ARROW_Y+36
  }

  private renderReturnArrow(ctx: CanvasRenderingContext2D) {
    const pulse = Math.sin(this.pulseT)
    const ax = this.ARROW_X, ay = this.ARROW_Y
    const baseAlpha = this.hoveringBack ? 0.85 : 0.32 + 0.08*pulse
    const scale = this.hoveringBack ? 1+0.06*Math.sin(this.pulseT*3) : 1
    ctx.save()
    ctx.translate(ax, ay); ctx.scale(scale, scale)
    ctx.fillStyle = `rgba(0,0,0,${baseAlpha*0.6})`; ctx.fillRect(-14,-34,60,68)
    ctx.fillStyle = `rgba(255,210,80,${baseAlpha})`
    ctx.fillRect(-4,-8,28,16); ctx.fillRect(24,-16,8,32); ctx.fillRect(32,-8,8,16)
    if (this.hoveringBack) {
      ctx.strokeStyle = `rgba(255,210,80,0.9)`; ctx.lineWidth = 2
      ctx.strokeRect(-14,-34,60,68)
    }
    ctx.restore()
  }
}

// ── 模块级工具 ────────────────────────────────────────────────────────

const CORNERS = ['tl','tr','br','bl'] as const

function ptDist(ax:number,ay:number,bx:number,by:number){
  return Math.sqrt((ax-bx)**2+(ay-by)**2)
}

function pointInQuad(px:number,py:number,a:Pt,b:Pt,c:Pt,d:Pt):boolean{
  const s1 = cross(a,b,px,py), s2 = cross(b,c,px,py)
  const s3 = cross(c,d,px,py), s4 = cross(d,a,px,py)
  return (s1>=0&&s2>=0&&s3>=0&&s4>=0)||(s1<=0&&s2<=0&&s3<=0&&s4<=0)
}

function cross(a:Pt,b:Pt,px:number,py:number){
  return (b.x-a.x)*(py-a.y)-(b.y-a.y)*(px-a.x)
}

function nextId(ids: number[]): number {
  return ids.length === 0 ? 1 : Math.max(...ids) + 1
}
