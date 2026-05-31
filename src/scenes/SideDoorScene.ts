import { AssetLoader } from '../engine/AssetLoader'
import { GameProgress } from '../engine/GameProgress'
import { ITEM } from '../data/progressKeys'

type ToastPhase = 'hidden' | 'fade-in' | 'visible' | 'fade-out'

// 门的热区（根据场景图目测，可在 Dev Mode 调整）
const DOOR = { x: 240, y: 70, w: 410, h: 530 }

export class SideDoorScene {
  private pulseT    = 0
  private hoveringBack = false
  private hoveringDoor = false

  // Toast 状态机
  private toastPhase: ToastPhase = 'hidden'
  private toastT     = 0
  private toastAlpha = 0
  private toastMsg   = ''
  private readonly FADE_IN  = 0.4
  private readonly VISIBLE  = 2.2
  private readonly FADE_OUT = 0.6

  // Dev 模式
  devMode = false

  private readonly ARROW_X = 1210
  private readonly ARROW_Y = 360

  constructor(
    private loader:   AssetLoader,
    private bgSrc:    string,
    private progress: GameProgress,
  ) {}

  // ── 主循环 ─────────────────────────────────────────────────────────
  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    this.hoveringBack = this.isArrowHit(mx, my)
    this.hoveringDoor = !this.devMode && this.isDoorHit(mx, my)

    if (this.toastPhase === 'fade-in') {
      this.toastT += dt
      this.toastAlpha = Math.min(this.toastT / this.FADE_IN, 1)
      if (this.toastT >= this.FADE_IN) { this.toastPhase = 'visible'; this.toastT = 0 }
    } else if (this.toastPhase === 'visible') {
      this.toastT += dt
      this.toastAlpha = 1
      if (this.toastT >= this.VISIBLE) { this.toastPhase = 'fade-out'; this.toastT = 0 }
    } else if (this.toastPhase === 'fade-out') {
      this.toastT += dt
      this.toastAlpha = Math.max(1 - this.toastT / this.FADE_OUT, 0)
      if (this.toastT >= this.FADE_OUT) { this.toastPhase = 'hidden'; this.toastAlpha = 0 }
    }
  }

  handleClick(x: number, y: number): string | null {
    if (this.isArrowHit(x, y)) return 'go-lobby'
    if (this.devMode) return null

    if (this.isDoorHit(x, y)) {
      if (this.progress.has(ITEM.STAFF_CARD)) {
        // 有员工卡 → 开门
        return 'side-door-open'
      } else {
        // 没有员工卡 → 提示
        this.triggerToast('需要员工卡才能开门')
      }
    }
    return null
  }

  handleDevKey(key: string) {
    if (!this.devMode) return
    // 9 键：切换员工卡状态
    if (key === '9') {
      if (this.progress.has(ITEM.STAFF_CARD)) {
        this.progress.unset(ITEM.STAFF_CARD)
        console.log('%c[Dev] 员工卡：已移除', 'color:#ff6666;font-weight:bold')
      } else {
        this.progress.set(ITEM.STAFF_CARD)
        console.log('%c[Dev] 员工卡：已获得 ✓', 'color:#00ff88;font-weight:bold')
      }
    }
  }

  // ── 渲染 ───────────────────────────────────────────────────────────
  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    // 门 hover 高亮
    if (this.hoveringDoor) {
      ctx.fillStyle = 'rgba(255,210,80,0.10)'
      ctx.fillRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h)
      ctx.strokeStyle = 'rgba(255,210,80,0.5)'
      ctx.lineWidth = 2
      ctx.setLineDash([6, 4])
      ctx.strokeRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h)
      ctx.setLineDash([])
    }

    this.renderReturnArrow(ctx)

    if (this.toastAlpha > 0) this.renderToast(ctx, W, H)

    // Dev 模式覆盖
    if (this.devMode) {
      // 门热区轮廓
      ctx.strokeStyle = '#ff88ff'
      ctx.lineWidth = 2
      ctx.setLineDash([4, 3])
      ctx.strokeRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h)
      ctx.setLineDash([])
      ctx.fillStyle = 'rgba(255,136,255,0.08)'
      ctx.fillRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h)

      // Dev HUD
      ctx.fillStyle = 'rgba(0,0,0,0.85)'
      ctx.fillRect(0, 0, W, 26)
      ctx.font = 'bold 12px monospace'
      ctx.textAlign = 'left'
      ctx.fillStyle = '#ff4444'
      ctx.fillText('◆ DEV [侧门]', 8, 17)
      const hasCard = this.progress.has(ITEM.STAFF_CARD)
      ctx.fillStyle = hasCard ? '#00ff88' : '#ff6666'
      ctx.fillText(`员工卡: ${hasCard ? '✓ 已获得' : '✗ 未获得'}  [9 切换]`, 160, 17)
    }

    // 底部提示
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H - 22, 280, 22)
    ctx.fillStyle = '#888'
    ctx.font = '11px monospace'
    ctx.textAlign = 'left'
    ctx.fillText('ESC / 点击箭头 返回大厅', 8, H - 6)
  }

  // ── Toast ──────────────────────────────────────────────────────────
  private triggerToast(msg: string) {
    this.toastMsg   = msg
    this.toastPhase = 'fade-in'
    this.toastT     = 0
    this.toastAlpha = 0
  }

  private renderToast(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const boxW = 460, boxH = 52
    const bx = (W - boxW) / 2, by = H / 2 - boxH / 2
    ctx.save()
    ctx.globalAlpha = this.toastAlpha
    ctx.fillStyle = 'rgba(10,5,2,0.92)'; ctx.fillRect(bx, by, boxW, boxH)
    ctx.strokeStyle = '#8B6914'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, boxW, boxH)
    ctx.strokeStyle = 'rgba(255,204,51,0.25)'; ctx.lineWidth = 1
    ctx.strokeRect(bx + 3, by + 3, boxW - 6, boxH - 6)
    ctx.fillStyle = '#e8d5a0'; ctx.font = 'bold 17px monospace'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(this.toastMsg, W / 2, by + boxH / 2)
    ctx.restore()
  }

  // ── 返回箭头 ───────────────────────────────────────────────────────
  private renderReturnArrow(ctx: CanvasRenderingContext2D) {
    const pulse = Math.sin(this.pulseT)
    const ax = this.ARROW_X, ay = this.ARROW_Y
    const baseAlpha = this.hoveringBack ? 0.85 : 0.32 + 0.08 * pulse
    const scale = this.hoveringBack ? 1 + 0.06 * Math.sin(this.pulseT * 3) : 1
    ctx.save()
    ctx.translate(ax, ay); ctx.scale(scale, scale)
    ctx.fillStyle = `rgba(0,0,0,${baseAlpha * 0.6})`; ctx.fillRect(-14, -34, 60, 68)
    ctx.fillStyle = `rgba(255,210,80,${baseAlpha})`
    ctx.fillRect(-4, -8, 28, 16); ctx.fillRect(24, -16, 8, 32); ctx.fillRect(32, -8, 8, 16)
    if (this.hoveringBack) {
      ctx.strokeStyle = `rgba(255,210,80,0.9)`; ctx.lineWidth = 2
      ctx.strokeRect(-14, -34, 60, 68)
    }
    ctx.restore()
  }

  private isArrowHit(x: number, y: number) {
    return x >= this.ARROW_X - 10 && x <= this.ARROW_X + 56
        && y >= this.ARROW_Y - 36 && y <= this.ARROW_Y + 36
  }

  private isDoorHit(x: number, y: number) {
    return x >= DOOR.x && x <= DOOR.x + DOOR.w
        && y >= DOOR.y && y <= DOOR.y + DOOR.h
  }
}
