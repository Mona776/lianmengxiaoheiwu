import { AssetLoader } from '../engine/AssetLoader'

export class EntranceScene {
  private pulseT = 0
  private hoveringBack = false

  private readonly ARROW_X = 1210
  private readonly ARROW_Y = 360

  constructor(private loader: AssetLoader, private bgSrc: string) {}

  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    const ax = this.ARROW_X
    const ay = this.ARROW_Y
    this.hoveringBack = mx >= ax - 10 && mx <= ax + 56 && my >= ay - 36 && my <= ay + 36
  }

  handleClick(x: number, y: number): string | null {
    const ax = this.ARROW_X
    const ay = this.ARROW_Y
    if (x >= ax - 10 && x <= ax + 56 && y >= ay - 36 && y <= ay + 36) return 'go-lobby'
    return null
  }

  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    this.renderReturnArrow(ctx)

    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H - 22, 280, 22)
    ctx.fillStyle = '#888'
    ctx.font = '11px monospace'
    ctx.fillText('ESC / 点击箭头 返回大厅', 8, H - 6)
  }

  private renderReturnArrow(ctx: CanvasRenderingContext2D) {
    const pulse = Math.sin(this.pulseT)
    const ax = this.ARROW_X
    const ay = this.ARROW_Y
    const baseAlpha = this.hoveringBack ? 0.85 : 0.32 + 0.08 * pulse
    const scale = this.hoveringBack ? 1 + 0.06 * Math.sin(this.pulseT * 3) : 1

    ctx.save()
    ctx.translate(ax, ay)
    ctx.scale(scale, scale)

    ctx.fillStyle = `rgba(0,0,0,${baseAlpha * 0.6})`
    ctx.fillRect(-14, -34, 60, 68)

    ctx.fillStyle = `rgba(255, 210, 80, ${baseAlpha})`
    ctx.fillRect(-4, -8, 28, 16)
    ctx.fillRect(24, -16, 8, 32)
    ctx.fillRect(32, -8,  8, 16)

    if (this.hoveringBack) {
      ctx.strokeStyle = `rgba(255, 210, 80, 0.9)`
      ctx.lineWidth = 2
      ctx.strokeRect(-14, -34, 60, 68)
    }

    ctx.restore()
  }
}
