export type MouseEventType = 'down' | 'up' | 'move' | 'click' | 'rightclick'

export interface MouseInput {
  type: MouseEventType
  x: number
  y: number
  button: number
}

export class InputManager {
  private mouseListeners: Array<(e: MouseInput) => void> = []
  private keyListeners: Array<(key: string) => void> = []

  constructor(private canvas: HTMLCanvasElement) {
    canvas.addEventListener('mousedown', e => {
      e.preventDefault()
      const pos = this.toVirtual(e)
      if (e.button === 2) {
        this.emitMouse({ type: 'rightclick', ...pos, button: 2 })
      } else {
        this.emitMouse({ type: 'down', ...pos, button: e.button })
      }
    })
    // mouseup / mousemove 绑到 window，拖出 canvas 范围也不丢失事件
    window.addEventListener('mouseup', e => {
      this.emitMouse({ type: 'up', ...this.toVirtual(e), button: e.button })
    })
    window.addEventListener('mousemove', e => {
      this.emitMouse({ type: 'move', ...this.toVirtual(e), button: e.button })
    })
    canvas.addEventListener('click', e => {
      this.emitMouse({ type: 'click', ...this.toVirtual(e), button: e.button })
    })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    window.addEventListener('keydown', e => {
      this.keyListeners.forEach(l => l(e.key))
    })
  }

  private toVirtual(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect()
    const scaleX = this.canvas.width / rect.width
    const scaleY = this.canvas.height / rect.height
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  private emitMouse(e: MouseInput) {
    this.mouseListeners.forEach(l => l(e))
  }

  onMouse(listener: (e: MouseInput) => void) {
    this.mouseListeners.push(listener)
  }

  onKey(listener: (key: string) => void) {
    this.keyListeners.push(listener)
  }
}
