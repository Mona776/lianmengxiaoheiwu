function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

// 横向飘移量（营业台切换用）
const DRIFT = 90
// 推进缩放量（门场景用）
const PUSH_SCALE = 1.25

type Phase =
  | 'idle'
  | 'intro-zoom'       // 大厅→营业台：预备镜头推进
  | 'crossfade'        // 大厅→营业台：飘移淡入淡出
  | 'crossfade-back'   // 营业台→大厅：飘移淡入淡出
  | 'push-in'          // 大厅→入口：镜头推进淡出→淡入
  | 'push-out'         // 入口→大厅：镜头退出淡出→淡入
  | 'slide-left'       // 大厅→电脑：从左侧推入淡入淡出
  | 'slide-right'      // 电脑→大厅：向右推出淡入淡出
  | 'done'

export class TransitionManager {
  private phase: Phase = 'idle'
  private t = 0
  private fromImg: HTMLImageElement | null = null
  private toImg:   HTMLImageElement | null = null
  private onDone: (() => void) | null = null

  // 推进时的焦点（门在主场景中的相对位置）
  private pushFx = 0.5
  private pushFy = 0.4

  private readonly INTRO_DURATION = 0.40
  private readonly FADE_DURATION  = 0.55
  private readonly PUSH_DURATION  = 0.65

  constructor(
    public lobbyImg:     HTMLImageElement,
    public counterImg:   HTMLImageElement,
    public entranceImg:  HTMLImageElement,
    public pcImg:        HTMLImageElement,
    public sideDoorImg:  HTMLImageElement,
    public powerRoomImg: HTMLImageElement,
    public chestImg:     HTMLImageElement,
  ) {}

  goToCounter(onDone: () => void) {
    this.fromImg = this.lobbyImg
    this.toImg   = this.counterImg
    this.phase   = 'intro-zoom'
    this.t = 0
    this.onDone = onDone
  }

  goToLobbyFromCounter(onDone: () => void) {
    this.fromImg = this.counterImg
    this.toImg   = this.lobbyImg
    this.phase   = 'crossfade-back'
    this.t = 0
    this.onDone = onDone
  }

  /** 从大厅推进到入口，fx/fy 为焦点（0~1 比例坐标） */
  goToEntrance(fx: number, fy: number, onDone: () => void) {
    this.fromImg = this.lobbyImg
    this.toImg   = this.entranceImg
    this.pushFx  = fx
    this.pushFy  = fy
    this.phase   = 'push-in'
    this.t = 0
    this.onDone = onDone
  }

  goToLobbyFromEntrance(onDone: () => void) {
    this.fromImg = this.entranceImg
    this.toImg   = this.lobbyImg
    this.phase   = 'push-out'
    this.t = 0
    this.onDone = onDone
  }

  /** 从大厅推进到侧门，fx/fy 为焦点（右侧门位置） */
  goToSideDoor(fx: number, fy: number, onDone: () => void) {
    this.fromImg = this.lobbyImg
    this.toImg   = this.sideDoorImg
    this.pushFx  = fx
    this.pushFy  = fy
    this.phase   = 'push-in'
    this.t = 0
    this.onDone = onDone
  }

  goToLobbyFromSideDoor(onDone: () => void) {
    this.fromImg = this.sideDoorImg
    this.toImg   = this.lobbyImg
    this.phase   = 'push-out'
    this.t = 0
    this.onDone = onDone
  }

  /** 营业台 → 箱子近景：镜头推进 */
  goToChest(fx: number, fy: number, onDone: () => void) {
    this.fromImg = this.counterImg
    this.toImg   = this.chestImg
    this.pushFx  = fx; this.pushFy = fy
    this.phase   = 'push-in'
    this.t = 0; this.onDone = onDone
  }

  goToCounterFromChest(onDone: () => void) {
    this.fromImg = this.chestImg
    this.toImg   = this.counterImg
    this.phase   = 'push-out'
    this.t = 0; this.onDone = onDone
  }

  /** 侧门 → 配电室：镜头推进 */
  goToPowerRoom(fx: number, fy: number, onDone: () => void) {
    this.fromImg = this.sideDoorImg
    this.toImg   = this.powerRoomImg
    this.pushFx  = fx
    this.pushFy  = fy
    this.phase   = 'push-in'
    this.t = 0
    this.onDone = onDone
  }

  /** 配电室 → 侧门：镜头退出 */
  goToSideDoorFromPowerRoom(onDone: () => void) {
    this.fromImg = this.powerRoomImg
    this.toImg   = this.sideDoorImg
    this.phase   = 'push-out'
    this.t = 0
    this.onDone = onDone
  }

  /** 大厅→电脑特写：从左侧推入 */
  goToPc(onDone: () => void) {
    this.fromImg = this.lobbyImg
    this.toImg   = this.pcImg
    this.phase   = 'slide-left'
    this.t = 0
    this.onDone = onDone
  }

  /** 电脑特写→大厅：向右推出 */
  goToLobbyFromPc(onDone: () => void) {
    this.fromImg = this.pcImg
    this.toImg   = this.lobbyImg
    this.phase   = 'slide-right'
    this.t = 0
    this.onDone = onDone
  }

  update(dt: number) {
    if (this.phase === 'idle' || this.phase === 'done') return

    const dur =
      this.phase === 'intro-zoom' ? this.INTRO_DURATION :
      this.phase === 'push-in' || this.phase === 'push-out' ? this.PUSH_DURATION :
      this.FADE_DURATION  // crossfade, crossfade-back, slide-left, slide-right

    this.t = Math.min(this.t + dt / dur, 1)

    if (this.t >= 1) {
      this.t = 0
      if (this.phase === 'intro-zoom') {
        this.phase = 'crossfade'
      } else {
        this.phase = 'done'
        this.onDone?.()
      }
    }
  }

  isActive(): boolean {
    return this.phase !== 'idle' && this.phase !== 'done'
  }

  render(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const from = this.fromImg
    const to   = this.toImg
    if (!from || !to) return

    const e = easeInOutCubic(this.t)

    switch (this.phase) {

      case 'intro-zoom': {
        // 大厅镜头向门的方向轻推
        const scale = 1 + 0.08 * easeOutCubic(this.t)
        const fx = W * 0.52
        const fy = H * 0.40
        ctx.save()
        ctx.translate(fx, fy)
        ctx.scale(scale, scale)
        ctx.translate(-fx, -fy)
        ctx.drawImage(from, 0, 0, W, H)
        ctx.restore()
        break
      }

      case 'crossfade': {
        // 大厅向右飘移淡出，营业台从左飘入淡入
        ctx.globalAlpha = 1 - e
        ctx.drawImage(from, DRIFT * e, 0, W, H)
        ctx.globalAlpha = e
        ctx.drawImage(to, -DRIFT * (1 - e), 0, W, H)
        ctx.globalAlpha = 1
        break
      }

      case 'crossfade-back': {
        // 营业台向左飘移淡出，大厅从右飘入淡入
        ctx.globalAlpha = 1 - e
        ctx.drawImage(from, -DRIFT * e, 0, W, H)
        ctx.globalAlpha = e
        ctx.drawImage(to, DRIFT * (1 - e), 0, W, H)
        ctx.globalAlpha = 1
        break
      }

      case 'push-in': {
        // 大厅以焦点为中心放大并淡出，入口场景淡入
        const scale = 1 + (PUSH_SCALE - 1) * e
        const fx = W * this.pushFx
        const fy = H * this.pushFy
        ctx.globalAlpha = 1 - e
        ctx.save()
        ctx.translate(fx, fy)
        ctx.scale(scale, scale)
        ctx.translate(-fx, -fy)
        ctx.drawImage(from, 0, 0, W, H)
        ctx.restore()
        ctx.globalAlpha = e
        ctx.drawImage(to, 0, 0, W, H)
        ctx.globalAlpha = 1
        break
      }

      case 'push-out': {
        // 入口场景淡出，大厅从焦点缩小淡入
        const scale = 1 + (PUSH_SCALE - 1) * (1 - e)
        const fx = W * this.pushFx
        const fy = H * this.pushFy
        ctx.globalAlpha = 1 - e
        ctx.drawImage(from, 0, 0, W, H)
        ctx.globalAlpha = e
        ctx.save()
        ctx.translate(fx, fy)
        ctx.scale(scale, scale)
        ctx.translate(-fx, -fy)
        ctx.drawImage(to, 0, 0, W, H)
        ctx.restore()
        ctx.globalAlpha = 1
        break
      }

      case 'slide-left': {
        // 旧场景向左漂移淡出，新场景从右侧飘入淡入
        ctx.globalAlpha = 1 - e
        ctx.drawImage(from, -DRIFT * e, 0, W, H)
        ctx.globalAlpha = e
        ctx.drawImage(to, DRIFT * (1 - e), 0, W, H)
        ctx.globalAlpha = 1
        break
      }

      case 'slide-right': {
        // 旧场景向右漂移淡出，新场景从左侧飘入淡入
        ctx.globalAlpha = 1 - e
        ctx.drawImage(from, DRIFT * e, 0, W, H)
        ctx.globalAlpha = e
        ctx.drawImage(to, -DRIFT * (1 - e), 0, W, H)
        ctx.globalAlpha = 1
        break
      }
    }
  }
}
