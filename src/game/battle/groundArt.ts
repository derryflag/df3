import Phaser from 'phaser'

// ===== 地面占位美术：运行时烘焙可无缝平铺的草地噪声贴图 =====
// 和占位单位贴图一样，不依赖外部美术资源；将来有正式地面贴图时只替换这个贴图键即可。

export const GRASS_TILE_KEY = 'ground-grass-tile'
export const GRASS_TILE_SIZE = 256

// 确定性伪随机（mulberry32）：保证每次生成的噪声图案一致
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function ensureGrassTile(scene: Phaser.Scene): string {
  if (scene.textures.exists(GRASS_TILE_KEY)) return GRASS_TILE_KEY

  const size = GRASS_TILE_SIZE
  const g = scene.make.graphics({}, false)
  g.fillStyle(0x6f8e54, 1)
  g.fillRect(0, 0, size, size)

  const rand = seededRandom(0x5eed1234)
  // 平铺无缝：边缘附近的形状在四个方向各复制一份（贴图范围外的部分会被裁剪）
  const wrap = [
    [0, 0], [size, 0], [-size, 0], [0, size], [0, -size]
  ] as const

  // 色斑：深浅不一的草地噪点
  const speckColors = [0x64834c, 0x7a9a5e, 0x6a8a50, 0x86a363, 0x5c7a47, 0x8f9c68]
  for (let i = 0; i < 900; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 1 + rand() * 3.2
    const color = speckColors[Math.floor(rand() * speckColors.length)]
    g.fillStyle(color, 0.22 + rand() * 0.3)
    for (const [ox, oy] of wrap) {
      g.fillEllipse(x + ox, y + oy, r * 2, r * 1.4)
    }
  }

  // 草叶：细短斜线
  for (let i = 0; i < 260; i++) {
    const x = rand() * size
    const y = rand() * size
    const len = 2 + rand() * 4
    const lean = (rand() - 0.5) * 2
    g.lineStyle(1, rand() < 0.5 ? 0x567442 : 0x8cab6d, 0.5)
    for (const [ox, oy] of wrap) {
      g.lineBetween(x + ox, y + oy, x + ox + lean, y + oy - len)
    }
  }

  g.generateTexture(GRASS_TILE_KEY, size, size)
  g.destroy()
  return GRASS_TILE_KEY
}
