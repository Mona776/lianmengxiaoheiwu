import { AssetLoader } from '../engine/AssetLoader'
import { GameProgress } from '../engine/GameProgress'
import { PuzzleElectricPanel } from '../engine/PuzzleElectricPanel'
import { FLAG } from '../data/progressKeys'

// 电箱热区（根据场景图目测）
const PANEL_BOX = { x: 140, y: 90, w: 310, h: 460 }

export class PowerRoomScene {
  private pulseT       = 0
  private hoveringBack = false
  private hoveringBox  = false
  private puzzle:       PuzzleElectricPanel

  private readonly ARROW_X = 1210
  private readonly ARROW_Y = 360

  constructor(
    private loader:   AssetLoader,
    private bgSrc:    string,
    private progress: GameProgress,
  ) {
    this.puzzle = new PuzzleElectricPanel(() => {
      // 谜题解开 → 恢复电源
      this.progress.set(FLAG.POWER_ON)
      console.log('%c[配电室] 通关！电源已恢复。', 'color:#00ff88;font-weight:bold')
    })
  }

  update(dt: number, mx: number, my: number) {
    this.pulseT += dt * 2.5
    this.hoveringBack = this.isArrowHit(mx, my)
    this.hoveringBox  = !this.puzzle.active && this.isPanelBoxHit(mx, my)
    this.puzzle.update(dt)
  }

  /** hover 光标判断用——纯查询，不触发任何副作用 */
  isHoverable(x: number, y: number): boolean {
    if (this.puzzle.active) return true   // 面板开着时全程 pointer
    return this.isArrowHit(x, y) || this.isPanelBoxHit(x, y)
  }

  handleClick(x: number, y: number): string | null {
    // 先让谜题处理点击
    if (this.puzzle.handleClick(x, y, 1280, 720)) return null

    if (this.isArrowHit(x, y)) return 'go-side-door'

    // 点击电箱
    if (this.isPanelBoxHit(x, y) && !this.puzzle.solved) {
      this.puzzle.open()
    }
    return null
  }

  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const bg = this.loader.get(this.bgSrc)
    if (bg) ctx.drawImage(bg, 0, 0, W, H)

    // 电箱 hover 高亮
    if (this.hoveringBox) {
      ctx.fillStyle = 'rgba(255,200,50,0.10)'
      ctx.fillRect(PANEL_BOX.x, PANEL_BOX.y, PANEL_BOX.w, PANEL_BOX.h)
      ctx.strokeStyle = 'rgba(255,200,50,0.5)'
      ctx.lineWidth = 2; ctx.setLineDash([6,4])
      ctx.strokeRect(PANEL_BOX.x, PANEL_BOX.y, PANEL_BOX.w, PANEL_BOX.h)
      ctx.setLineDash([])
    }

    // 已解决状态：电箱上显示绿灯
    if (this.puzzle.solved) {
      const glow = 0.5 + 0.5*Math.sin(this.pulseT*2)
      ctx.fillStyle = `rgba(0,220,80,${glow*0.7})`
      ctx.beginPath(); ctx.arc(180, 108, 10, 0, Math.PI*2); ctx.fill()
      ctx.fillStyle = '#00ff66'; ctx.font='bold 12px monospace'
      ctx.textAlign='left'; ctx.fillText('电源已恢复', 196, 114)
    }

    this.renderReturnArrow(ctx)

    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.fillRect(0, H - 22, 280, 22)
    ctx.fillStyle = '#888'
    ctx.font = '11px monospace'
    ctx.textAlign = 'left'
    ctx.fillText('ESC / 点击箭头 返回', 8, H - 6)

    // 谜题叠加层
    this.puzzle.render(ctx, W, H)
  }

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

  private isPanelBoxHit(x: number, y: number) {
    return x >= PANEL_BOX.x && x <= PANEL_BOX.x + PANEL_BOX.w
        && y >= PANEL_BOX.y && y <= PANEL_BOX.y + PANEL_BOX.h
  }
}
