// 战场布局与透视投影
// 逻辑坐标 (row, col) → 世界像素坐标 + 缩放。
// 采用固定透视映射：行缩放只与 row 有关，不随相机移动变化（等同预渲染透视背景的做法）。

export const ROWS = 16          // 纵向行数（纵深）
export const COLS = 24          // 横向列数（比视口宽，靠相机平移查看）

export const TILE_W = 64        // 基准格宽（scale = 1 时的世界像素）
export const TILE_D = 62        // 基准行距（scale = 1 时的世界像素）

export const SCALE_FAR = 0.55   // 最远行缩放
export const SCALE_NEAR = 1.45  // 最近行缩放

// 透视曲线指数：>1 让远处更压缩、近处展开更明显
const PERSPECTIVE_POWER = 1.15

// 第 0 行中心的世界 y
export const ROW0_Y = 140

// 地面横向外扩列数（保证相机滚到边界时地面上不露底）
export const GROUND_EXT_COLS = 40

const DEPTH_SPAN = TILE_D * (ROWS - 1)
const DEPTH_AT_U1 = DEPTH_SPAN * (SCALE_FAR + (SCALE_NEAR - SCALE_FAR) / (PERSPECTIVE_POWER + 1))

export interface ProjectedPoint {
  x: number
  y: number
  scale: number
}

// 连续行坐标 rowPos（正常范围 [0, ROWS-1]）处的透视缩放；越界取端点值
export function rowScaleAt(rowPos: number): number {
  const u = rowPos / (ROWS - 1)
  if (u <= 0) return SCALE_FAR
  if (u >= 1) return SCALE_NEAR
  return SCALE_FAR + (SCALE_NEAR - SCALE_FAR) * Math.pow(u, PERSPECTIVE_POWER)
}

// 连续行坐标处相对第 0 行中心的纵深距离（世界 px）
// 对 u 积分得到：相邻两行中心间距 = TILE_D * 该行缩放 —— 远行间距小、近行间距大
export function rowDepthAt(rowPos: number): number {
  const u = rowPos / (ROWS - 1)
  if (u <= 0) return DEPTH_SPAN * SCALE_FAR * u
  if (u >= 1) return DEPTH_AT_U1 + DEPTH_SPAN * SCALE_NEAR * (u - 1)
  return DEPTH_SPAN * (
    SCALE_FAR * u +
    ((SCALE_NEAR - SCALE_FAR) / (PERSPECTIVE_POWER + 1)) * Math.pow(u, PERSPECTIVE_POWER + 1)
  )
}

// 连续行坐标对应的世界 y
export function rowYAt(rowPos: number): number {
  return ROW0_Y + rowDepthAt(rowPos)
}

// 投影任意连续格子坐标（允许 ±0.5 等边界值，用于画地面梯形）
// x 同样乘以该行缩放 → 列间距近宽远窄，竖线向远处收敛
export function projectPoint(rowPos: number, colPos: number): ProjectedPoint {
  const scale = rowScaleAt(rowPos)
  return {
    x: (colPos - (COLS - 1) / 2) * TILE_W * scale,
    y: rowYAt(rowPos),
    scale
  }
}

// 投影单位站位的整数格子
export function projectCell(row: number, col: number): ProjectedPoint {
  return projectPoint(row, col)
}

const HALF_BOARD_NEAR = (COLS / 2) * TILE_W * SCALE_NEAR
const CAMERA_MARGIN_X = 160
const CAMERA_MARGIN_TOP = 80
const CAMERA_MARGIN_BOTTOM = 120

// 相机可滚动范围（世界坐标矩形）
export const CAMERA_BOUNDS = {
  x: -HALF_BOARD_NEAR - CAMERA_MARGIN_X,
  y: -CAMERA_MARGIN_TOP,
  width: HALF_BOARD_NEAR * 2 + CAMERA_MARGIN_X * 2,
  height: rowYAt(ROWS - 0.5) + CAMERA_MARGIN_BOTTOM + CAMERA_MARGIN_TOP
}

// 地面（棋盘）最远 / 最近的行边界，画梯形时使用
export const GROUND_FAR_ROW = -0.5
export const GROUND_NEAR_ROW = ROWS - 0.5
