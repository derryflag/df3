import { reactive } from 'vue'
import type { Side } from '../game/battle/placeholderArt'

// ===== HUD 状态（Vue 响应式）=====
// BattleScene 每 tick（100ms）写入兵力/总血量/小地图光点/倒计时，每帧写入相机视野框；
// Vue 侧顶部信息栏、小地图、结算横幅直接读取这里的数据。

export interface HudRect {
  x: number
  y: number
  w: number
  h: number
}

export interface HudSide {
  alive: number   // 存活人数（含武将）
  total: number   // 初始总人数
  hp: number      // 存活单位当前总血量
  maxHp: number   // 存活单位最大总血量
  hpRatio: number // hp / maxHp（0..1），用于顶部血条宽度
}

export interface HudDot {
  x: number
  y: number
  side: Side
  hero: boolean
}

export type HudPhase = 'loading' | 'fighting' | 'finished'

export interface HudState {
  phase: HudPhase
  resultText: string
  resultSub: string
  elapsedSec: number
  remainSec: number
  limitSec: number
  left: HudSide
  right: HudSide
  dots: HudDot[]
  camera: HudRect // 当前相机视野（世界坐标）
  world: HudRect  // 相机可活动范围（世界坐标），小地图据此映射
}

function emptySide(): HudSide {
  return { alive: 0, total: 0, hp: 0, maxHp: 0, hpRatio: 0 }
}

export const hud = reactive<HudState>({
  phase: 'loading',
  resultText: '',
  resultSub: '',
  elapsedSec: 0,
  remainSec: 0,
  limitSec: 0,
  left: emptySide(),
  right: emptySide(),
  dots: [],
  camera: { x: 0, y: 0, w: 0, h: 0 },
  world: { x: 0, y: 0, w: 0, h: 0 }
})

// 场景 create 时重置（也用于将来重新开局）
export function resetHud(total: number, limitSec: number, world: HudRect): void {
  hud.phase = 'fighting'
  hud.resultText = ''
  hud.resultSub = ''
  hud.elapsedSec = 0
  hud.remainSec = limitSec
  hud.limitSec = limitSec
  hud.left = { alive: total, total, hp: 0, maxHp: 0, hpRatio: 1 }
  hud.right = { alive: total, total, hp: 0, maxHp: 0, hpRatio: 1 }
  hud.dots = []
  hud.world = { ...world }
}

// ===== 相机平移命令通道：HUD（小地图）→ BattleScene =====
type PanHandler = (worldX: number, worldY: number) => void

let panHandler: PanHandler | null = null

export function registerPanHandler(handler: PanHandler | null): void {
  panHandler = handler
}

// 让相机中心移动到指定世界坐标
export function panCameraToWorld(worldX: number, worldY: number): void {
  panHandler?.(worldX, worldY)
}

// 秒 → mm:ss
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}
