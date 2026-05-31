export interface SharedState {
  powerRestored: boolean
}

// SceneEditor 遗留类型
export interface PaletteItem { src: string; label: string; defaultW?: number; defaultH?: number }
export interface SpriteInstance { src: string; x: number; y: number; w: number; h: number; id: number | string; interactive?: boolean; action?: string }
export interface SceneData { id?: string; sprites: SpriteInstance[] }

export interface Pt { x: number; y: number }

export interface StickerQuad {
  id: number
  value: string
  tl: Pt; tr: Pt; br: Pt; bl: Pt
}

export interface ScreenQuad {
  id: number
  label: string
  tl: Pt; tr: Pt; br: Pt; bl: Pt
}

export interface CounterSprite {
  id:  number
  src: string   // public 路径，如 '/assets/sprites/chest.png'
  tl: Pt; tr: Pt; br: Pt; bl: Pt
}

export interface ParchmentNote {
  id: number
  lines: string[]    // 便签文字，每行一条
  tl: Pt; tr: Pt; br: Pt; bl: Pt
}

export interface SignBoard {
  id: number
  text: string   // 支持换行：用 \n 分隔
  style: 'wood' | 'metal'  // wood=木牌做旧 metal=金属铭牌
  x: number
  y: number
  w: number
  h: number
}
