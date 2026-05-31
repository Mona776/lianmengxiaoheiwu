import { AssetLoader } from '../engine/AssetLoader'
import { InputManager, MouseInput } from '../engine/InputManager'
import { PaletteItem, SceneData, SpriteInstance } from '../types'

const VIRTUAL_W = 1280
const VIRTUAL_H = 720
const PALETTE_W = 220
const SCENE_W = VIRTUAL_W - PALETTE_W
const TOOLBAR_H = 40

interface PlacedSprite {
  _uid: number
  id: string
  src: string
  x: number
  y: number
  w: number
  h: number
  interactive: boolean
  action: string
  label: string
}

let _uidCounter = 1

export class SceneEditor {
  private placed: PlacedSprite[] = []
  private selectedPaletteIdx = 0
  private dragging: PlacedSprite | null = null
  private dragOffX = 0
  private dragOffY = 0
  private selected: PlacedSprite | null = null
  private mouseX = 0
  private mouseY = 0
  private exportFlash = 0

  constructor(
    private backgroundSrc: string,
    private palette: PaletteItem[],
    private loader: AssetLoader,
    input: InputManager,
  ) {
    input.onMouse(this.handleMouse.bind(this))
    input.onKey(this.handleKey.bind(this))
  }

  private handleMouse(e: MouseInput) {
    this.mouseX = e.x
    this.mouseY = e.y

    // Palette panel
    if (e.x >= SCENE_W) {
      if (e.type === 'click') {
        const idx = Math.floor((e.y - TOOLBAR_H - 30) / 88)
        if (idx >= 0 && idx < this.palette.length) {
          this.selectedPaletteIdx = idx
          this.selected = null
        }
      }
      return
    }

    // Toolbar
    if (e.y < TOOLBAR_H) return

    // Scene area
    if (e.type === 'down') {
      const hit = this.hitSprite(e.x, e.y)
      if (hit) {
        this.selected = hit
        this.dragging = hit
        this.dragOffX = e.x - hit.x
        this.dragOffY = e.y - hit.y
      } else {
        this.placeSprite(e.x, e.y)
      }
    }

    if (e.type === 'move' && this.dragging) {
      this.dragging.x = Math.round(e.x - this.dragOffX)
      this.dragging.y = Math.round(e.y - this.dragOffY)
    }

    if (e.type === 'up') {
      this.dragging = null
    }

    if (e.type === 'rightclick') {
      const hit = this.hitSprite(e.x, e.y)
      if (hit) {
        this.placed = this.placed.filter(s => s._uid !== hit._uid)
        if (this.selected?._uid === hit._uid) this.selected = null
      }
    }
  }

  private handleKey(key: string) {
    if (key === 's' || key === 'S') this.exportJSON()

    if ((key === 'Delete' || key === 'Backspace') && this.selected) {
      this.placed = this.placed.filter(s => s._uid !== this.selected!._uid)
      this.selected = null
    }

    if (this.selected) {
      const step = 1
      if (key === 'ArrowLeft')  this.selected.x -= step
      if (key === 'ArrowRight') this.selected.x += step
      if (key === 'ArrowUp')    this.selected.y -= step
      if (key === 'ArrowDown')  this.selected.y += step
    }

    // Scale selected sprite
    if (this.selected) {
      if (key === '[') { this.selected.w = Math.max(20, this.selected.w - 5); this.selected.h = Math.max(20, this.selected.h - 5) }
      if (key === ']') { this.selected.w += 5; this.selected.h += 5 }
    }
  }

  private placeSprite(mx: number, my: number) {
    const item = this.palette[this.selectedPaletteIdx]
    const uid = _uidCounter++
    const sprite: PlacedSprite = {
      _uid: uid,
      id: `${item.label}_${uid}`,
      label: item.label,
      src: item.src,
      x: Math.round(mx - item.defaultW / 2),
      y: Math.round(my - item.defaultH),
      w: item.defaultW,
      h: item.defaultH,
      interactive: false,
      action: '',
    }
    this.placed.push(sprite)
    this.selected = sprite
    this.dragging = sprite
    this.dragOffX = item.defaultW / 2
    this.dragOffY = item.defaultH
  }

  private hitSprite(x: number, y: number): PlacedSprite | null {
    for (let i = this.placed.length - 1; i >= 0; i--) {
      const s = this.placed[i]
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
        return s
      }
    }
    return null
  }

  private exportJSON() {
    const data: SceneData = {
      id: 'lobby',
      background: this.backgroundSrc,
      sprites: this.placed.map(({ _uid, label, ...rest }): SpriteInstance => rest),
    }
    const json = JSON.stringify(data, null, 2)
    console.log('%c=== SCENE JSON ===', 'color: #00ff88; font-weight: bold; font-size: 14px')
    console.log(json)

    // Copy to clipboard
    navigator.clipboard?.writeText(json).then(() => {
      console.log('%c✓ JSON 已复制到剪贴板', 'color: #00ff88')
    })

    this.exportFlash = 60
  }

  render(ctx: CanvasRenderingContext2D, _dt: number) {
    if (this.exportFlash > 0) this.exportFlash--

    // 1. Background (scene area only)
    const bg = this.loader.get(this.backgroundSrc)
    if (bg) {
      ctx.drawImage(bg, 0, 0, SCENE_W, VIRTUAL_H)
    } else {
      ctx.fillStyle = '#1a0a05'
      ctx.fillRect(0, 0, SCENE_W, VIRTUAL_H)
      ctx.fillStyle = '#444'
      ctx.font = '16px monospace'
      ctx.fillText('加载背景中...', SCENE_W / 2 - 60, VIRTUAL_H / 2)
    }

    // 2. Placed sprites
    for (const sprite of this.placed) {
      const img = this.loader.get(sprite.src)
      if (img) {
        ctx.drawImage(img, sprite.x, sprite.y, sprite.w, sprite.h)
      } else {
        ctx.fillStyle = 'rgba(255,100,0,0.4)'
        ctx.fillRect(sprite.x, sprite.y, sprite.w, sprite.h)
      }

      // Selection highlight
      if (this.selected?._uid === sprite._uid) {
        ctx.strokeStyle = '#00ffcc'
        ctx.lineWidth = 2
        ctx.setLineDash([4, 4])
        ctx.strokeRect(sprite.x - 1, sprite.y - 1, sprite.w + 2, sprite.h + 2)
        ctx.setLineDash([])

        // Corner handles
        const handles = [
          [sprite.x, sprite.y],
          [sprite.x + sprite.w, sprite.y],
          [sprite.x, sprite.y + sprite.h],
          [sprite.x + sprite.w, sprite.y + sprite.h],
        ]
        ctx.fillStyle = '#00ffcc'
        for (const [hx, hy] of handles) {
          ctx.fillRect(hx - 4, hy - 4, 8, 8)
        }

        // Coords label
        ctx.fillStyle = 'rgba(0,0,0,0.8)'
        ctx.fillRect(sprite.x, sprite.y - 22, 200, 20)
        ctx.fillStyle = '#00ffcc'
        ctx.font = '11px monospace'
        ctx.fillText(
          `x:${sprite.x}  y:${sprite.y}  ${sprite.w}×${sprite.h}`,
          sprite.x + 4,
          sprite.y - 6,
        )
      }
    }

    // 3. Ghost sprite preview at cursor
    if (
      this.mouseX < SCENE_W &&
      this.mouseY > TOOLBAR_H &&
      !this.dragging &&
      !this.hitSprite(this.mouseX, this.mouseY)
    ) {
      const item = this.palette[this.selectedPaletteIdx]
      const img = this.loader.get(item.src)
      if (img) {
        ctx.globalAlpha = 0.4
        ctx.drawImage(
          img,
          this.mouseX - item.defaultW / 2,
          this.mouseY - item.defaultH,
          item.defaultW,
          item.defaultH,
        )
        ctx.globalAlpha = 1
      }
    }

    // 4. Toolbar
    ctx.fillStyle = 'rgba(0,0,0,0.9)'
    ctx.fillRect(0, 0, VIRTUAL_W, TOOLBAR_H)

    ctx.fillStyle = '#ff4444'
    ctx.font = 'bold 13px monospace'
    ctx.fillText('◆ EDITOR', 10, 26)

    ctx.fillStyle = '#666'
    ctx.font = '11px monospace'
    ctx.fillText('点击放置  拖拽移动  右键删除  ↑↓←→微调  [ ] 缩放', 100, 26)

    // Mouse coords
    ctx.fillStyle = '#555'
    ctx.fillText(`${Math.round(this.mouseX)}, ${Math.round(this.mouseY)}`, SCENE_W - 90, 26)

    // Export button
    const btnColor = this.exportFlash > 0 ? '#ffffff' : '#00ff88'
    const btnBg = this.exportFlash > 0 ? '#00aa55' : '#003322'
    ctx.fillStyle = btnBg
    ctx.fillRect(SCENE_W - 210, 6, 108, 28)
    ctx.fillStyle = btnColor
    ctx.font = 'bold 12px monospace'
    ctx.fillText(this.exportFlash > 0 ? '✓ 已复制!' : 'S: 导出JSON', SCENE_W - 205, 25)

    // Sprite count
    ctx.fillStyle = '#444'
    ctx.font = '11px monospace'
    ctx.fillText(`sprites: ${this.placed.length}`, SCENE_W - 320, 26)

    // 5. Palette panel
    ctx.fillStyle = 'rgba(8,4,2,0.97)'
    ctx.fillRect(SCENE_W, 0, PALETTE_W, VIRTUAL_H)

    // Divider
    ctx.strokeStyle = '#2a1a0a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(SCENE_W, 0)
    ctx.lineTo(SCENE_W, VIRTUAL_H)
    ctx.stroke()

    // Palette title
    ctx.fillStyle = '#555'
    ctx.font = 'bold 11px monospace'
    ctx.fillText('素材库', SCENE_W + 10, TOOLBAR_H + 20)

    // Palette items
    this.palette.forEach((item, i) => {
      const itemY = TOOLBAR_H + 30 + i * 88
      const isSelected = i === this.selectedPaletteIdx

      ctx.fillStyle = isSelected ? 'rgba(0,255,136,0.1)' : 'rgba(255,255,255,0.02)'
      ctx.fillRect(SCENE_W + 4, itemY, PALETTE_W - 8, 82)

      if (isSelected) {
        ctx.strokeStyle = '#00ff88'
        ctx.lineWidth = 1
        ctx.strokeRect(SCENE_W + 4, itemY, PALETTE_W - 8, 82)
      }

      // Thumbnail
      const img = this.loader.get(item.src)
      if (img) {
        ctx.drawImage(img, SCENE_W + 8, itemY + 6, 68, 60)
      } else {
        ctx.fillStyle = '#1a1a1a'
        ctx.fillRect(SCENE_W + 8, itemY + 6, 68, 60)
        ctx.fillStyle = '#333'
        ctx.font = '10px monospace'
        ctx.fillText('loading', SCENE_W + 14, itemY + 40)
      }

      // Label & size
      ctx.fillStyle = isSelected ? '#00ff88' : '#888'
      ctx.font = (isSelected ? 'bold ' : '') + '11px monospace'
      ctx.fillText(item.label, SCENE_W + 82, itemY + 22)
      ctx.fillStyle = '#444'
      ctx.font = '10px monospace'
      ctx.fillText(`${item.defaultW}×${item.defaultH}`, SCENE_W + 82, itemY + 38)
      ctx.fillText('[ ] 缩放', SCENE_W + 82, itemY + 54)
    })

    // Bottom status
    ctx.fillStyle = 'rgba(0,0,0,0.8)'
    ctx.fillRect(0, VIRTUAL_H - 22, SCENE_W, 22)
    ctx.fillStyle = '#444'
    ctx.font = '10px monospace'
    const selInfo = this.selected
      ? `选中: ${this.selected.label} @ (${this.selected.x}, ${this.selected.y})`
      : '点击空白处放置素材'
    ctx.fillText(selInfo, 8, VIRTUAL_H - 6)
    ctx.fillText('Tab: 切换游戏模式', SCENE_W - 140, VIRTUAL_H - 6)
  }

  getSceneData(): SceneData {
    return {
      id: 'lobby',
      background: this.backgroundSrc,
      sprites: this.placed.map(({ _uid, label, ...rest }): SpriteInstance => rest),
    }
  }
}
