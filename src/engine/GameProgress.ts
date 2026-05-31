// ─────────────────────────────────────────────────────────────────────────────
// GameProgress — 全局游戏进度管理器
//
// 用法：
//   p.set(FLAG.POWER_ON)               // 标记事件发生
//   p.has(FLAG.POWER_ON)               // 判断是否已发生
//   p.has(ITEM.KEY, PUZZLE.MORSE)      // 同时满足多个条件（AND）
//   p.any(FLAG.READ_DIARY, FLAG.X)     // 满足任一条件（OR）
// ─────────────────────────────────────────────────────────────────────────────

export class GameProgress {
  private achieved = new Set<string>()

  /** 判断所有 key 是否都已达成（AND） */
  has(...keys: string[]): boolean {
    return keys.every(k => this.achieved.has(k))
  }

  /** 判断任意一个 key 是否已达成（OR） */
  any(...keys: string[]): boolean {
    return keys.some(k => this.achieved.has(k))
  }

  /** 标记一个或多个 key 为已达成 */
  set(...keys: string[]): this {
    keys.forEach(k => this.achieved.add(k))
    return this
  }

  /** 取消标记（谨慎使用，一般谜题状态是单向的） */
  unset(...keys: string[]): this {
    keys.forEach(k => this.achieved.delete(k))
    return this
  }

  /** 调试用：打印当前所有已达成的状态 */
  debug() {
    const sorted = [...this.achieved].sort()
    console.log('%c[GameProgress]', 'color:#00ffcc;font-weight:bold')
    if (sorted.length === 0) {
      console.log('  (空)')
    } else {
      sorted.forEach(k => console.log(`  ✓ ${k}`))
    }
  }
}
