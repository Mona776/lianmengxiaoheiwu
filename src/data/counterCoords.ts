// ─────────────────────────────────────────────────────────────────────────────
// 营业台场景（CounterScene）坐标数据
// Dev Mode 调好后按 P 输出，把结果粘回这里，不需要动 CounterScene.ts
// ─────────────────────────────────────────────────────────────────────────────
import type { ParchmentNote, CounterSprite } from '../types'

export const COUNTER_SPRITES: CounterSprite[] = [
  { id:1, src:'/assets/sprites/chest.png', tl:{x:578,y:315}, tr:{x:729,y:360}, br:{x:677,y:436}, bl:{x:551,y:405} },
]

export const COUNTER_NOTES: ParchmentNote[] = [
  { id:1, lines:[], tl:{x:944,y:296}, tr:{x:987,y:298}, br:{x:991,y:350}, bl:{x:941,y:358} },
]
