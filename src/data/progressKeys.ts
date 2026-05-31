// ─────────────────────────────────────────────────────────────────────────────
// 游戏进度 Key 常量
// 所有 item / puzzle / flag 都在这里统一定义，避免拼写错误
// 新增状态：在对应分类下加一行常量即可
// ─────────────────────────────────────────────────────────────────────────────

/** 道具（捡到后永久持有） */
export const ITEM = {
  STAFF_CARD: 'item:staff_card',  // 员工卡，开侧门用
  CHEST_OPENED: 'item:chest_opened',  // 已从箱子拿走员工卡
} as const

/** 谜题（完成后永久标记） */
export const PUZZLE = {
} as const

/** 事件标志（发生后永久标记） */
export const FLAG = {
  POWER_ON: 'flag:power_on',  // 已有的通电状态（原 sharedState.powerRestored）
} as const

export type ProgressKey = string
