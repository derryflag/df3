import { COLS, ROWS } from './layout'
import { Side } from './placeholderArt'

// ===== 阵型生成器 =====
// 每侧按“后排武将 + 纵深方阵 + 前排中央先锋”生成站位，左右镜像。
// 默认 100 人：1 武将 + 99 士兵（6 列 × 16 行方块 = 96，+ 前排中央 3 名先锋）。
// 行/列都以左侧为基准定义，右侧用 COLS - 1 - col 镜像。

export interface FormationSlot {
  row: number
  col: number
  isHero: boolean
}

const HERO_ROW = 8
const HERO_COL = 1                      // 左侧武将基准列（右 22）
const SOLDIER_COLS = [2, 3, 4, 5, 6, 7, 8, 9, 10]  // 从后往前的候选列（最多可放 9 × 16 = 144 名士兵）

// 同一列内的填充顺序：从第 8 行开始向两侧交替展开 [8, 7, 9, 6, 10, 5, ...]
// 这样人数不足一整列时，新增的列总是从阵型中央开始，保持左右对称
function rowFillOrder(): number[] {
  const order: number[] = []
  for (let i = 0; i < ROWS; i++) {
    const offset = Math.ceil(i / 2)
    const row = i % 2 === 0 ? HERO_ROW + offset : HERO_ROW - offset
    if (row >= 0 && row < ROWS) order.push(row)
  }
  // 兜底：万一取整导致某个行号缺失，补齐（正常 ROWS=16 时不会触发）
  for (let r = 0; r < ROWS; r++) {
    if (!order.includes(r)) order.push(r)
  }
  return order.slice(0, ROWS)
}

export function buildFormation(side: Side, total = 100): FormationSlot[] {
  const mirrorCol = (col: number) => (side === 'left' ? col : COLS - 1 - col)
  const slots: FormationSlot[] = [
    { row: HERO_ROW, col: mirrorCol(HERO_COL), isHero: true }
  ]
  const rows = rowFillOrder()
  outer: for (const col of SOLDIER_COLS) {
    for (const row of rows) {
      if (slots.length >= total) break outer
      slots.push({ row, col: mirrorCol(col), isHero: false })
    }
  }
  return slots
}
