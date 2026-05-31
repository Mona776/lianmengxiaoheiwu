export class GameLoop {
  private running = false
  private lastTime = 0
  private rafId = 0

  constructor(
    private onUpdate: (dt: number) => void,
    private onRender: () => void,
  ) {}

  start() {
    this.running = true
    this.lastTime = performance.now()
    this.rafId = requestAnimationFrame(this.loop.bind(this))
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.rafId)
  }

  private loop(now: number) {
    if (!this.running) return
    const dt = Math.min((now - this.lastTime) / 1000, 0.05)
    this.lastTime = now
    this.onUpdate(dt)
    this.onRender()
    this.rafId = requestAnimationFrame(this.loop.bind(this))
  }
}
