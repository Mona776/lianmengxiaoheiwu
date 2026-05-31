import { AssetLoader } from '../engine/AssetLoader'
import { MouseInput } from '../engine/InputManager'
import type { Pt } from '../types'

interface ScreenQuad { tl: Pt; tr: Pt; br: Pt; bl: Pt }

const CORNERS = ['tl', 'tr', 'br', 'bl'] as const
const HANDLE_R = 7

function ptDist(ax: number, ay: number, bx: number, by: number) {
  return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2)
}
function cross(a: Pt, b: Pt, px: number, py: number) {
  return (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)
}
function pointInQuad(px: number, py: number, a: Pt, b: Pt, c: Pt, d: Pt) {
  const s = [cross(a,b,px,py), cross(b,c,px,py), cross(c,d,px,py), cross(d,a,px,py)]
  return s.every(v => v >= 0) || s.every(v => v <= 0)
}

export class OfficeScene {
  private pulseT = 0
  private crtT   = 0    // CRT 动画时钟
  private fadeIn = 0
  private readonly FADE_DUR = 1.2

  // 笔记本屏幕四边形（Dev Mode 可调整）
  screen: ScreenQuad = {
    tl: { x: 425, y: 257 },
    tr: { x: 846, y: 258 },
    br: { x: 847, y: 487 },
    bl: { x: 425, y: 487 },
  }

  private hovering = false

  // Dev 模式
  devMode = false
  private devSelCorner: 'tl'|'tr'|'br'|'bl'|null = null
  private devDragging = false
  private devDragOffX = 0
  private devDragOffY = 0

  constructor(private loader: AssetLoader, private bgSrc: string) {}

  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2
    this.crtT   += dt
    this.fadeIn  = Math.min(this.fadeIn + dt / this.FADE_DUR, 1)
    const { tl, tr, br, bl } = this.screen
    this.hovering = !this.devMode && pointInQuad(mx, my, tl, tr, br, bl)
  }

  isHoverable(x: number, y: number): boolean {
    const { tl, tr, br, bl } = this.screen
    return pointInQuad(x, y, tl, tr, br, bl)
  }

  handleClick(x: number, y: number): string | null {
    if (this.devMode) return null
    if (this.isHoverable(x, y)) return 'show-desktop'
    return null
  }

  // ── Dev Mouse ─────────────────────────────────────────────────────
  handleDevMouse(e: MouseInput) {
    if (!this.devMode) return
    const sc = this.screen

    if (e.type === 'down') {
      // 先检查角点
      for (const c of CORNERS) {
        const pt = sc[c]
        if (ptDist(e.x, e.y, pt.x, pt.y) <= HANDLE_R + 4) {
          this.devSelCorner = c
          this.devDragging = true
          return
        }
      }
      // 点在屏幕内部 → 整体移动
      if (pointInQuad(e.x, e.y, sc.tl, sc.tr, sc.br, sc.bl)) {
        this.devSelCorner = null
        this.devDragging = true
        this.devDragOffX = e.x
        this.devDragOffY = e.y
      }
    }

    if (e.type === 'move' && this.devDragging) {
      if (this.devSelCorner) {
        sc[this.devSelCorner] = { x: Math.round(e.x), y: Math.round(e.y) }
      } else {
        const dx = Math.round(e.x - this.devDragOffX)
        const dy = Math.round(e.y - this.devDragOffY)
        this.devDragOffX = e.x; this.devDragOffY = e.y
        for (const c of CORNERS) sc[c] = { x: sc[c].x + dx, y: sc[c].y + dy }
      }
    }

    if (e.type === 'up') {
      this.devDragging = false
      this.printScreen()
    }
  }

  handleDevKey(key: string) {
    if (!this.devMode) return
    if (key === 'p' || key === 'P') this.printScreen()
    // 方向键微调选中角
    if (this.devSelCorner) {
      const sc = this.screen
      const dx = key==='ArrowLeft'?-1:key==='ArrowRight'?1:0
      const dy = key==='ArrowUp'  ?-1:key==='ArrowDown' ?1:0
      if (dx||dy) sc[this.devSelCorner] = { x: sc[this.devSelCorner].x+dx, y: sc[this.devSelCorner].y+dy }
    }
  }

  // ── Render ────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.save()
    ctx.globalAlpha = this.fadeIn

    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    this.renderLaptopScreen(ctx)

    if (this.devMode) this.renderDevOverlay(ctx)

    ctx.restore()
  }

  // ── 笔记本屏幕（亮光 LCD + CRT 动画）───────────────────────────
  private renderLaptopScreen(ctx: CanvasRenderingContext2D) {
    const { tl, tr, br, bl } = this.screen
    const cx = (tl.x + tr.x + br.x + bl.x) / 4
    const cy = (tl.y + tr.y + br.y + bl.y) / 4
    const r  = Math.max(
      ptDist(cx, cy, tl.x, tl.y), ptDist(cx, cy, br.x, br.y),
    ) * 1.15

    const drawPath = () => {
      ctx.beginPath()
      ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y)
      ctx.lineTo(br.x, br.y); ctx.lineTo(bl.x, bl.y)
      ctx.closePath()
    }

    const minX = Math.min(tl.x, tr.x, br.x, bl.x) - 10
    const minY = Math.min(tl.y, tr.y, br.y, bl.y) - 10
    const maxX = Math.max(tl.x, tr.x, br.x, bl.x) + 10
    const maxY = Math.max(tl.y, tr.y, br.y, bl.y) + 10
    const W = maxX - minX, H = maxY - minY

    // CRT 动画参数（比 CRT 更活跃：亮度更高，闪烁更细腻）
    const flicker    = 0.88 + Math.sin(this.crtT * 9.7) * 0.06 + Math.sin(this.crtT * 31.3) * 0.03
    const scanOffset = (this.crtT * 80) % 8    // 扫描线滚动：LCD 刷新感，比 CRT 快
    const breathe    = 0.5 + 0.5 * Math.sin(this.crtT * 0.8)  // 0~1 慢速呼吸

    ctx.save()
    drawPath(); ctx.clip()

    // ① 屏幕底色（深蓝黑）
    ctx.fillStyle = '#0a0c14'
    ctx.fillRect(minX, minY, W, H)

    // ② 主背光（中心亮，比 CRT 透明度高 3~4 倍）
    const glow = ctx.createRadialGradient(cx, cy - H * 0.05, 0, cx, cy, r)
    glow.addColorStop(0,   `rgba(200,230,255,${0.68 * flicker})`)
    glow.addColorStop(0.4, `rgba(155,205,255,${0.42 * flicker})`)
    glow.addColorStop(0.75,`rgba(90,160,240,${0.15 * flicker})`)
    glow.addColorStop(1,   'rgba(50,110,200,0)')
    ctx.fillStyle = glow
    ctx.fillRect(minX, minY, W, H)

    // ③ 呼吸光（整体亮度周期波动，模拟屏保待机感）
    ctx.fillStyle = `rgba(180,220,255,${breathe * 0.06 * flicker})`
    ctx.fillRect(minX, minY, W, H)

    // ④ 台灯暖光反射（左侧橘黄）
    const warm = ctx.createRadialGradient(minX + 40, maxY - 20, 0, minX + 40, maxY - 20, r * 0.55)
    warm.addColorStop(0, 'rgba(255,175,55,0.16)')
    warm.addColorStop(1, 'rgba(255,175,55,0)')
    ctx.fillStyle = warm; ctx.fillRect(minX, minY, W, H)

    // ⑤ 顶部高光条（LCD 背光上边缘更亮）
    const topGrad = ctx.createLinearGradient(cx, minY, cx, minY + H * 0.14)
    topGrad.addColorStop(0, `rgba(230,245,255,${0.32 * flicker})`)
    topGrad.addColorStop(1, 'rgba(230,245,255,0)')
    ctx.fillStyle = topGrad; ctx.fillRect(minX, minY, W, H * 0.14)

    // ⑥ 扫描线（LCD 刷新感，比 CRT 更密更快，但更淡）
    ctx.fillStyle = `rgba(0,20,60,${0.06 * flicker})`
    for (let y = minY - 8 + scanOffset; y < maxY + 8; y += 8) {
      ctx.fillRect(minX, y, W, 3)
    }

    // ⑦ 单根高亮扫描条（模拟屏幕刷新扫描线，从上往下循环）
    const scanLineY = minY + ((this.crtT * 120) % (maxY - minY + 40)) - 20
    const scanLineGrad = ctx.createLinearGradient(cx, scanLineY - 6, cx, scanLineY + 6)
    scanLineGrad.addColorStop(0,   'rgba(200,235,255,0)')
    scanLineGrad.addColorStop(0.5, `rgba(200,235,255,${0.18 * flicker})`)
    scanLineGrad.addColorStop(1,   'rgba(200,235,255,0)')
    ctx.fillStyle = scanLineGrad
    ctx.fillRect(minX, scanLineY - 6, W, 12)

    // ⑧ hover：更亮脉冲 + 提示文字
    if (this.hovering) {
      const hp = 0.14 + 0.07 * Math.sin(this.pulseT)
      const hGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.65)
      hGlow.addColorStop(0, `rgba(220,242,255,${hp * 2.2})`)
      hGlow.addColorStop(1, 'rgba(220,242,255,0)')
      ctx.fillStyle = hGlow; ctx.fillRect(minX, minY, W, H)

      ctx.fillStyle = `rgba(210,235,255,${0.70 + 0.18 * Math.sin(this.pulseT * 1.4)})`
      ctx.font = 'bold 15px monospace'
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText('点击唤醒', cx, cy)
    }

    ctx.restore()

    // ⑨ 屏幕外溢光（照亮键盘和桌面，比 CRT 亮）
    const outerGlow = ctx.createRadialGradient(
      cx, cy + (maxY - cy) * 0.25, 0,
      cx, cy + (maxY - cy) * 0.25, r * 1.3,
    )
    outerGlow.addColorStop(0, `rgba(150,205,255,${0.14 * flicker})`)
    outerGlow.addColorStop(1, 'rgba(150,205,255,0)')
    ctx.fillStyle = outerGlow
    ctx.fillRect(minX - 50, minY - 20, W + 100, H + 140)
  }

  // ── Dev 覆盖层 ────────────────────────────────────────────────────
  private renderDevOverlay(ctx: CanvasRenderingContext2D) {
    const sc = this.screen

    const drawPath = () => {
      ctx.beginPath()
      ctx.moveTo(sc.tl.x, sc.tl.y); ctx.lineTo(sc.tr.x, sc.tr.y)
      ctx.lineTo(sc.br.x, sc.br.y); ctx.lineTo(sc.bl.x, sc.bl.y)
      ctx.closePath()
    }

    drawPath()
    ctx.strokeStyle = '#ff88ff'; ctx.lineWidth = 2
    ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([])

    for (const c of CORNERS) {
      const pt = sc[c]
      const isActive = this.devSelCorner === c
      ctx.beginPath(); ctx.arc(pt.x, pt.y, HANDLE_R, 0, Math.PI * 2)
      ctx.fillStyle = isActive ? '#ffff00' : '#ff88ff'; ctx.fill()
      ctx.strokeStyle = '#330022'; ctx.lineWidth = 1.5; ctx.stroke()
    }

    // HUD
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 0, 500, 26)
    ctx.fillStyle = '#ff4444'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left'
    ctx.fillText('◆ DEV [办公室屏幕]  拖角点调透视 · 拖内部移动 · P输出坐标 · D退出', 8, 17)

    if (this.devSelCorner) {
      const pt = sc[this.devSelCorner]
      ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(0, 694, 400, 26)
      ctx.fillStyle = '#ff88ff'
      ctx.fillText(`角: ${this.devSelCorner.toUpperCase()}  (${pt.x}, ${pt.y})  ↑↓←→微调`, 8, 710)
    }
  }

  private printScreen() {
    const { tl, tr, br, bl } = this.screen
    console.log('%c=== OfficeScene 屏幕坐标 ===', 'color:#ff88ff;font-weight:bold')
    console.log(`%c  screen: { tl:{x:${tl.x},y:${tl.y}}, tr:{x:${tr.x},y:${tr.y}}, br:{x:${br.x},y:${br.y}}, bl:{x:${bl.x},y:${bl.y}} }`, 'color:#ff88ff')
  }
}
