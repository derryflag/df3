import Phaser from 'phaser'
import { SCALE_FAR, SCALE_NEAR } from './layout'

export type Side = 'left' | 'right'
export type UnitKind = 'hero' | 'soldier'
export type UnitAnim = 'idle' | 'walk' | 'attack' | 'hit' | 'dead'

// ===== 占位美术：用 Graphics 烘焙成 spritesheet，对外接口与将来替换正式贴图时保持一致 =====
// 每帧 96×64，脚底锚点在 (48, 60)；12 帧按 4 列 × 3 行排在 384×192 的贴图里。
// 贴图默认人物朝右（+x），右军通过 flipX 镜像。

export const UNIT_FRAME_W = 96
export const UNIT_FRAME_H = 64
export const UNIT_FOOT_X = UNIT_FRAME_W / 2
export const UNIT_FOOT_Y = UNIT_FRAME_H - 4
export const UNIT_ORIGIN_Y = UNIT_FOOT_Y / UNIT_FRAME_H  // Sprite 原点 y：让 Sprite 的 y 正好等于脚底世界 y
export const UNIT_BODY_H = 48                            // 脚底到头顶高度（scale = 1）

// 空气透视：行缩放 → 向雾色混合的比例；量化成 FOG_LEVELS 档，每档烘焙一套贴图
const FOG_COLOR = 0xa9bccd
const FOG_MAX = 0.42
export const FOG_LEVELS = 6

export function fogLevelAtScale(scale: number): number {
  const t = Phaser.Math.Clamp((SCALE_NEAR - scale) / (SCALE_NEAR - SCALE_FAR), 0, 1)
  return Math.round(t * (FOG_LEVELS - 1))
}

const FRAME_NAMES = [
  'idle_0', 'idle_1',
  'walk_0', 'walk_1', 'walk_2', 'walk_3',
  'attack_0', 'attack_1', 'attack_2',
  'hit_0',
  'dead_0', 'dead_1'
] as const

const SHEET_COLS = 4
const SHEET_ROWS = Math.ceil(FRAME_NAMES.length / SHEET_COLS)

interface AnimDef {
  frames: number[]
  frameRate: number
  repeat: number
}

const ANIM_DEFS: Record<UnitAnim, AnimDef> = {
  idle: { frames: [0, 1], frameRate: 2, repeat: -1 },
  walk: { frames: [2, 3, 4, 5], frameRate: 8, repeat: -1 },
  attack: { frames: [6, 7, 8], frameRate: 12, repeat: 0 },
  hit: { frames: [9], frameRate: 10, repeat: 0 },
  dead: { frames: [10, 11], frameRate: 6, repeat: 0 }
}

function sheetKeyFor(side: Side, kind: UnitKind, fogLevel: number): string {
  return `unit-${side}-${kind}-fog${fogLevel}`
}

// ===== 配色（含雾色混合） =====

interface UnitPalette {
  main: number
  light: number
  dark: number
  outline: number
  skin: number
  leg: number
  legDark: number
  cape: number
  trim: number
  halo: number
  wood: number
  metal: number
}

function mixColor(color: number, target: number, t: number): number {
  const r = ((color >> 16) & 0xff) * (1 - t) + ((target >> 16) & 0xff) * t
  const g = ((color >> 8) & 0xff) * (1 - t) + ((target >> 8) & 0xff) * t
  const b = (color & 0xff) * (1 - t) + (target & 0xff) * t
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)
}

function shadeColor(color: number, factor: number): number {
  const r = Math.min(255, Math.floor(((color >> 16) & 0xff) * factor))
  const g = Math.min(255, Math.floor(((color >> 8) & 0xff) * factor))
  const b = Math.min(255, Math.floor((color & 0xff) * factor))
  return (r << 16) | (g << 8) | b
}

function buildPalette(side: Side, kind: UnitKind, fogLevel: number): UnitPalette {
  const fogT = (fogLevel / (FOG_LEVELS - 1)) * FOG_MAX
  const mix = (c: number) => mixColor(c, FOG_COLOR, fogT)
  const main = side === 'left' ? 0xff5555 : 0x5555ff
  return {
    main: mix(main),
    light: mix(shadeColor(main, 1.22)),
    dark: mix(shadeColor(main, 0.62)),
    outline: mix(0x22262e),
    skin: mix(0xffd0a0),
    leg: mix(0x3a3f4a),
    legDark: mix(0x2a2e36),
    cape: mix(shadeColor(main, 0.45)),
    trim: mix(kind === 'hero' ? 0xffd769 : 0xd8dde6),
    halo: mix(0xffe08a),
    wood: mix(0x8a5a2b),
    metal: mix(0xd7dee8)
  }
}

// ===== 姿势参数 =====
// 坐标系：脚底 (0,0)，y 向上为负；spearAngle 以“向前(+x)”为 0°，90° 为竖直向上。

interface Pose {
  bob: number          // 身体上下浮动（负值为上）
  lean: number         // 躯干前后倾斜（x 偏移）
  legSwing: number     // 前腿 + / 后腿 -
  handX: number        // 持枪手位置（相对脚底）
  handY: number
  spearAngle: number   // 长枪角度（度）
  headDx: number       // 头部额外偏移
  swoosh?: boolean     // 是否绘制枪头挥击弧光
}

const POSES: Record<string, Pose> = {
  idle_0: { bob: 0, lean: 0, legSwing: 0, handX: 5, handY: -20, spearAngle: 82, headDx: 0 },
  idle_1: { bob: -1, lean: 0, legSwing: 0, handX: 5, handY: -19, spearAngle: 80, headDx: 0 },
  walk_0: { bob: 0, lean: 1, legSwing: 3.2, handX: 5, handY: -20, spearAngle: 76, headDx: 0 },
  walk_1: { bob: -1.5, lean: 1, legSwing: 0.4, handX: 5, handY: -20, spearAngle: 80, headDx: 0 },
  walk_2: { bob: 0, lean: 1, legSwing: -3.2, handX: 5, handY: -20, spearAngle: 76, headDx: 0 },
  walk_3: { bob: -1.5, lean: 1, legSwing: -0.4, handX: 5, handY: -20, spearAngle: 80, headDx: 0 },
  attack_0: { bob: -1, lean: -2, legSwing: 1, handX: 2, handY: -23, spearAngle: 55, headDx: 0 },
  attack_1: { bob: 0, lean: 3, legSwing: 3.2, handX: 8, handY: -25, spearAngle: 2, headDx: 1, swoosh: true },
  attack_2: { bob: 0, lean: 1.5, legSwing: 1, handX: 6, handY: -22, spearAngle: 28, headDx: 0 },
  hit_0: { bob: 1, lean: -3.5, legSwing: -1, handX: 1, handY: -21, spearAngle: 100, headDx: -1.5 }
}

function drawStandingFrame(
  g: Phaser.GameObjects.Graphics,
  ox: number,
  oy: number,
  pose: Pose,
  kind: UnitKind,
  p: UnitPalette
): void {
  const k = kind === 'hero' ? 1.08 : 1
  const px = ox + UNIT_FOOT_X
  const py = oy + UNIT_FOOT_Y
  // 局部坐标：X/Y 以脚底为原点、按体型系数 k 缩放
  const X = (v: number) => px + v * k
  const Y = (v: number) => py + v * k

  // 地面接触阴影
  g.fillStyle(0x000000, 0.28)
  g.fillEllipse(X(0), Y(1), 25 * k, 7 * k)

  // 披风（英雄，画在躯干后面）
  if (kind === 'hero') {
    g.fillStyle(p.outline)
    g.fillRect(X(pose.lean - 13), Y(pose.bob - 35), 9 * k, 26 * k)
    g.fillStyle(p.cape)
    g.fillRect(X(pose.lean - 12), Y(pose.bob - 34), 7 * k, 24 * k)
  }

  // 双腿（后腿暗、前腿亮）
  const legTop = pose.bob - 15
  const legW = 5
  const legH = 15
  const backLegX = -2 - pose.legSwing
  const frontLegX = 2 + pose.legSwing
  g.fillStyle(p.legDark)
  g.fillRect(X(backLegX - legW / 2), Y(legTop), legW * k, legH * k + 1)
  g.fillRect(X(backLegX - legW / 2 + 0.5), Y(-2), (legW + 2) * k, 2 * k)
  g.fillStyle(p.leg)
  g.fillRect(X(frontLegX - legW / 2), Y(legTop), legW * k, legH * k + 1)
  g.fillRect(X(frontLegX - legW / 2 + 0.5), Y(-2), (legW + 2) * k, 2 * k)

  // 躯干（描边 + 背部暗面 + 主色 + 受光边）
  const torsoX = pose.lean
  const bodyTop = pose.bob - 35
  const bodyW = 14
  const bodyH = 20
  g.fillStyle(p.outline)
  g.fillRect(X(torsoX - bodyW / 2 - 1), Y(bodyTop - 1), (bodyW + 2) * k, (bodyH + 2) * k)
  g.fillStyle(p.dark)
  g.fillRect(X(torsoX - bodyW / 2), Y(bodyTop), bodyW * k, bodyH * k)
  g.fillStyle(p.main)
  g.fillRect(X(torsoX - bodyW / 2 + 4), Y(bodyTop + 0.5), (bodyW - 4) * k, (bodyH - 1) * k)
  g.fillStyle(p.light)
  g.fillRect(X(torsoX + bodyW / 2 - 3.4), Y(bodyTop + 2), 2.6 * k, (bodyH - 5) * k)
  if (kind === 'hero') {
    g.fillStyle(p.trim)
    g.fillRect(X(torsoX - 5), Y(bodyTop - 0.5), 11 * k, 3 * k)
  }

  // 头部（先画英雄光环，再画头盔/侧脸/眼睛；人物朝右）
  const headX = torsoX + pose.headDx
  const headY = pose.bob - 41.5
  const headR = 6.5
  if (kind === 'hero') {
    g.fillStyle(p.halo, 0.45)
    g.fillCircle(X(headX), Y(headY), (headR + 4.5) * k)
  }
  g.fillStyle(p.outline)
  g.fillCircle(X(headX), Y(headY), (headR + 1) * k)
  g.fillStyle(p.dark)
  g.fillCircle(X(headX - 0.6), Y(headY - 0.6), headR * k)
  g.fillStyle(p.skin)
  g.fillCircle(X(headX + 1.6), Y(headY + 1.6), (headR - 2.6) * k)
  g.fillStyle(p.outline)
  g.fillRect(X(headX + 3), Y(headY + 0.2), 1.6 * k, 1.6 * k)
  if (kind === 'hero') {
    g.fillStyle(p.trim)
    g.fillRect(X(headX - 1.5), Y(headY - headR - 3.6), 3 * k, 4 * k)
  }

  // 持枪手臂 + 长枪
  const shoulderX = torsoX + 4
  const shoulderY = pose.bob - 32
  const handX = pose.handX
  const handY = pose.handY + pose.bob
  g.lineStyle(3.6 * k, p.outline, 1)
  g.lineBetween(X(shoulderX), Y(shoulderY), X(handX), Y(handY))
  g.lineStyle(2 * k, p.light, 1)
  g.lineBetween(X(shoulderX + 0.4), Y(shoulderY + 0.4), X(handX), Y(handY))

  const rad = Phaser.Math.DegToRad(pose.spearAngle)
  const dirX = Math.cos(rad)
  const dirY = -Math.sin(rad)
  const perpX = -dirY
  const perpY = dirX
  const shaftLen = kind === 'hero' ? 26 : 22
  const buttX = handX - dirX * 8
  const buttY = handY - dirY * 8
  const tipX = handX + dirX * shaftLen
  const tipY = handY + dirY * shaftLen
  g.lineStyle(2.3 * k, p.wood, 1)
  g.lineBetween(X(buttX), Y(buttY), X(tipX), Y(tipY))
  g.fillStyle(p.metal)
  g.fillTriangle(
    X(tipX + perpX * 2.4), Y(tipY + perpY * 2.4),
    X(tipX - perpX * 2.4), Y(tipY - perpY * 2.4),
    X(tipX + dirX * 5.5), Y(tipY + dirY * 5.5)
  )

  // 攻击帧的枪头挥击弧光
  if (pose.swoosh) {
    g.lineStyle(2.4 * k, 0xffffff, 0.55)
    g.beginPath()
    g.arc(X(handX), Y(handY), 16 * k, -0.85, 0.85, false)
    g.strokePath()
  }
}

function drawDeadFrame(
  g: Phaser.GameObjects.Graphics,
  ox: number,
  oy: number,
  kind: UnitKind,
  p: UnitPalette,
  stage: 0 | 1
): void {
  const k = kind === 'hero' ? 1.08 : 1
  const px = ox + UNIT_FOOT_X
  const py = oy + UNIT_FOOT_Y
  const X = (v: number) => px + v * k
  const Y = (v: number) => py + v * k

  // 阴影（倒地后更宽）
  g.fillStyle(0x000000, 0.26)
  g.fillEllipse(X(0), Y(1), 36 * k, 10 * k)

  // 掉落在地上的长枪
  const spearY = -2 - stage * 1.5
  g.lineStyle(2.2 * k, p.wood, 1)
  g.lineBetween(X(-27), Y(spearY + 1), X(20), Y(spearY - 2))
  g.fillStyle(p.metal)
  g.fillTriangle(X(20), Y(spearY + 0.4), X(20), Y(spearY - 4.4), X(26), Y(spearY - 2))

  if (stage === 0) {
    // 倒下中：半跪后仰
    if (kind === 'hero') {
      g.fillStyle(p.outline)
      g.fillRect(X(-17), Y(-21), 8 * k, 15 * k)
      g.fillStyle(p.cape)
      g.fillRect(X(-16), Y(-20), 6 * k, 13 * k)
    }
    g.fillStyle(p.legDark)
    g.fillRect(X(-10), Y(-9), 6 * k, 9 * k)
    g.fillRect(X(-5), Y(-7), 6 * k, 7 * k)
    g.fillStyle(p.outline)
    g.fillRect(X(-12), Y(-22), 21 * k, 13 * k)
    g.fillStyle(p.dark)
    g.fillRect(X(-11), Y(-21), 19 * k, 11 * k)
    g.fillStyle(p.main)
    g.fillRect(X(-8), Y(-20), 13 * k, 9 * k)
    g.fillStyle(p.light)
    g.fillRect(X(-8), Y(-13.5), 13 * k, 2.2 * k)
    if (kind === 'hero') {
      g.fillStyle(p.trim)
      g.fillRect(X(-11), Y(-21), 4 * k, 3 * k)
    }
    // 头（向后倒）
    g.fillStyle(p.outline)
    g.fillCircle(X(-17), Y(-19), 7.5 * k)
    g.fillStyle(p.dark)
    g.fillCircle(X(-17.5), Y(-19.5), 6.5 * k)
    g.fillStyle(p.skin)
    g.fillCircle(X(-15), Y(-17), 4 * k)
  } else {
    // 平躺
    if (kind === 'hero') {
      g.fillStyle(p.outline)
      g.fillRect(X(-23), Y(-8.5), 10 * k, 7 * k)
      g.fillStyle(p.cape)
      g.fillRect(X(-22), Y(-7.5), 8 * k, 5 * k)
    }
    g.fillStyle(p.outline)
    g.fillRect(X(-16), Y(-10), 28 * k, 10 * k)
    g.fillStyle(p.dark)
    g.fillRect(X(-15), Y(-9), 26 * k, 8 * k)
    g.fillStyle(p.main)
    g.fillRect(X(-13), Y(-8), 22 * k, 6 * k)
    g.fillStyle(p.light)
    g.fillRect(X(-13), Y(-8), 22 * k, 1.6 * k)
    if (kind === 'hero') {
      g.fillStyle(p.trim)
      g.fillRect(X(-10), Y(-7), 3 * k, 5 * k)
    }
    // 头
    if (kind === 'hero') {
      g.fillStyle(p.halo, 0.28)
      g.fillEllipse(X(16), Y(-6), 30 * k, 22 * k)
    }
    g.fillStyle(p.outline)
    g.fillCircle(X(16), Y(-6), 7.5 * k)
    g.fillStyle(p.dark)
    g.fillCircle(X(15.5), Y(-6.5), 6.5 * k)
    g.fillStyle(p.skin)
    g.fillCircle(X(17.5), Y(-4.5), 4 * k)
  }
}

function bakeSheet(scene: Phaser.Scene, side: Side, kind: UnitKind, fogLevel: number): string {
  const key = sheetKeyFor(side, kind, fogLevel)
  const palette = buildPalette(side, kind, fogLevel)
  const g = scene.make.graphics({}, false)

  FRAME_NAMES.forEach((name, i) => {
    const ox = (i % SHEET_COLS) * UNIT_FRAME_W
    const oy = Math.floor(i / SHEET_COLS) * UNIT_FRAME_H
    if (name === 'dead_0') drawDeadFrame(g, ox, oy, kind, palette, 0)
    else if (name === 'dead_1') drawDeadFrame(g, ox, oy, kind, palette, 1)
    else drawStandingFrame(g, ox, oy, POSES[name], kind, palette)
  })

  g.generateTexture(key, SHEET_COLS * UNIT_FRAME_W, SHEET_ROWS * UNIT_FRAME_H)
  g.destroy()

  // 把整张贴图按网格切成命名帧，动画按帧名引用
  const texture = scene.textures.get(key)
  FRAME_NAMES.forEach((name, i) => {
    const ox = (i % SHEET_COLS) * UNIT_FRAME_W
    const oy = Math.floor(i / SHEET_COLS) * UNIT_FRAME_H
    texture.add(name, 0, ox, oy, UNIT_FRAME_W, UNIT_FRAME_H)
  })
  return key
}

export interface UnitAnimSet {
  sheetKey: string
  animKeys: Record<UnitAnim, string>
}

// 缓存已注册的动画集（TextureManager / AnimationManager 为 game 级单例，可跨场景复用）
const animSets = new Map<string, UnitAnimSet>()

export function ensureUnitAnims(scene: Phaser.Scene, side: Side, kind: UnitKind, fogLevel: number): UnitAnimSet {
  const sheetKey = sheetKeyFor(side, kind, fogLevel)
  const cached = animSets.get(sheetKey)
  if (cached && scene.textures.exists(sheetKey) && scene.anims.exists(cached.animKeys.idle)) {
    return cached
  }

  if (!scene.textures.exists(sheetKey)) bakeSheet(scene, side, kind, fogLevel)

  const animKeys = {} as Record<UnitAnim, string>
  for (const anim of Object.keys(ANIM_DEFS) as UnitAnim[]) {
    const key = `${sheetKey}-${anim}`
    animKeys[anim] = key
    if (!scene.anims.exists(key)) {
      const def = ANIM_DEFS[anim]
      scene.anims.create({
        key,
        frames: def.frames.map((i) => ({ key: sheetKey, frame: FRAME_NAMES[i] })),
        frameRate: def.frameRate,
        repeat: def.repeat
      })
    }
  }

  const set: UnitAnimSet = { sheetKey, animKeys }
  animSets.set(sheetKey, set)
  return set
}
