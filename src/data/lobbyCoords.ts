// ─────────────────────────────────────────────────────────────────────────────
// 大厅场景（LobbyScene）坐标数据
// Dev Mode 调好后按 P 输出，把结果粘回这里即可，不需要动 LobbyScene.ts
// ─────────────────────────────────────────────────────────────────────────────
import type { StickerQuad, ScreenQuad, SignBoard } from '../types'

export const LOBBY_STICKERS: StickerQuad[] = [
  { id:1, value:'01', tl:{x:813,y:346}, tr:{x:816,y:353}, br:{x:841,y:369}, bl:{x:814,y:368} },
  { id:2, value:'02', tl:{x:728,y:433}, tr:{x:729,y:452}, br:{x:750,y:480}, bl:{x:727,y:471} },
  { id:3, value:'03', tl:{x:1051,y:440},tr:{x:1067,y:455},br:{x:1072,y:471},bl:{x:1052,y:468}},
  { id:4, value:'04', tl:{x:885,y:437}, tr:{x:892,y:452}, br:{x:912,y:467}, bl:{x:884,y:467} },
  { id:5, value:'05', tl:{x:722,y:344}, tr:{x:722,y:355}, br:{x:754,y:401}, bl:{x:723,y:380} },
  { id:6, value:'06', tl:{x:899,y:345}, tr:{x:912,y:354}, br:{x:938,y:378}, bl:{x:899,y:362} },
]

export const LOBBY_SIGNS: SignBoard[] = [
  { id:1, text:'配电间',    style:'metal', x:1090, y:220, w:110, h:60 },
  { id:2, text:'Staff Only', style:'wood',  x:1090, y:300, w:110, h:60 },
]

export const LOBBY_SCREENS: ScreenQuad[] = [
  { id:1, label:'01', tl:{x:628,y:448}, tr:{x:687,y:449}, br:{x:688,y:493}, bl:{x:628,y:492} },
  { id:2, label:'02', tl:{x:945,y:447}, tr:{x:1009,y:447},br:{x:1009,y:495},bl:{x:947,y:493} },
  { id:3, label:'03', tl:{x:756,y:344}, tr:{x:793,y:344}, br:{x:792,y:374}, bl:{x:757,y:373} },
  { id:4, label:'04', tl:{x:785,y:447}, tr:{x:849,y:447}, br:{x:851,y:494}, bl:{x:786,y:493} },
  { id:5, label:'05', tl:{x:663,y:344}, tr:{x:698,y:345}, br:{x:699,y:368}, bl:{x:665,y:371} },
  { id:6, label:'06', tl:{x:846,y:344}, tr:{x:877,y:345}, br:{x:878,y:372}, bl:{x:845,y:373} },
]
