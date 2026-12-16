import Phaser from 'phaser'
import { GAME_WIDTH } from '../config'

type Side = 'left' | 'right'

interface Unit {
  // 圆(武将) 或 方块(士兵) 都能用 GameObjects.Shape 表示
  shape: Phaser.GameObjects.Shape
  hp: number
  maxHp: number
  side: Side
  attackCooldown: number // 剩余冷却(秒)
  isHero: boolean
  alive: boolean
}

// 横版战场：左侧红军 vs 右侧蓝军，各 1 武将 + N 士兵，自动寻敌 PK
export class BattleScene extends Phaser.Scene {
  private units: Unit[] = []
  private hpBars!: Phaser.GameObjects.Graphics
  private resultText!: Phaser.GameObjects.Text
  private readonly groundY = 460

  constructor() {
    super('BattleScene')
  }

  create() {
    this.drawBackground()
    this.hpBars = this.add.graphics()
    this.resultText = this.add.text(GAME_WIDTH / 2, 40, '', {
      fontSize: '24px',
      color: '#fff',
      stroke: '#000',
      strokeThickness: 4
    }).setOrigin(0.5).setVisible(false)

    // 左红军 / 右蓝军
    this.spawnSide('left', 90, 0xff5555)
    this.spawnSide('right', GAME_WIDTH - 90, 0x5555ff)

    // 固定步长逻辑：每 100ms 推进一次战斗
    this.time.addEvent({
      delay: 100,
      loop: true,
      callback: this.tick,
      callbackScope: this
    })
  }

  private drawBackground() {
    const g = this.add.graphics()
    // 天空
    g.fillStyle(0x4a6a8a, 1)
    g.fillRect(0, 0, GAME_WIDTH, this.groundY)
    // 地面
    g.fillStyle(0x3a5a3a, 1)
    g.fillRect(0, this.groundY, GAME_WIDTH, 540 - this.groundY)
    // 地面线
    g.fillStyle(0x6a9a6a, 1)
    g.fillRect(0, this.groundY, GAME_WIDTH, 3)
  }

  private spawnSide(side: Side, baseX: number, color: number) {
    // 武将（圆，大）
    const hero = this.add.circle(baseX, this.groundY - 26, 26, color)
    hero.setStrokeStyle(2, 0xffffff)
    this.units.push({
      shape: hero,
      hp: 600,
      maxHp: 600,
      side,
      attackCooldown: 0,
      isHero: true,
      alive: true
    })

    // 士兵（方块，小）—— 分几列排开
    const soldierCount = 24
    const cols = 4
    const rowsPerCol = 6
    for (let i = 0; i < soldierCount; i++) {
      const col = Math.floor(i / rowsPerCol)
      const row = i % rowsPerCol
      const dirSign = side === 'left' ? 1 : -1
      const x = baseX + dirSign * (24 + col * 22)
      const y = this.groundY - 10 - row * 4
      const rect = this.add.rectangle(x, y, 14, 14, color)
      rect.setStrokeStyle(1, 0x000000)
      this.units.push({
        shape: rect,
        hp: 60,
        maxHp: 60,
        side,
        attackCooldown: 0,
        isHero: false,
        alive: true
      })
    }
  }

  private tick = () => {
    const dt = 0.1
    let leftAlive = 0
    let rightAlive = 0

    for (const u of this.units) {
      if (!u.alive) continue
      if (u.side === 'left') leftAlive++
      else rightAlive++

      u.attackCooldown = Math.max(0, u.attackCooldown - dt)

      const target = this.findNearestEnemy(u)
      if (!target) continue

      const dx = target.shape.x - u.shape.x
      const dy = target.shape.y - u.shape.y
      const dist = Math.hypot(dx, dy) || 0.0001

      const attackRange = u.isHero ? 44 : 16
      const speed = u.isHero ? 36 : 58 // 像素/秒

      if (dist > attackRange) {
        u.shape.x += (dx / dist) * speed * dt
        u.shape.y += (dy / dist) * speed * dt
      } else if (u.attackCooldown <= 0) {
        const dmg = u.isHero ? 32 : 9
        target.hp -= dmg
        u.attackCooldown = u.isHero ? 1.0 : 0.8
        this.tweens.add({
          targets: target.shape,
          alpha: 0.3,
          duration: 60,
          yoyo: true
        })
        if (target.hp <= 0) {
          target.alive = false
          target.shape.setVisible(false)
        }
      }
    }

    this.drawHpBars()
    this.checkResult(leftAlive, rightAlive)
  }

  private findNearestEnemy(u: Unit): Unit | null {
    let best: Unit | null = null
    let bestDist = Infinity
    for (const other of this.units) {
      if (!other.alive || other.side === u.side) continue
      const d = Math.hypot(other.shape.x - u.shape.x, other.shape.y - u.shape.y)
      if (d < bestDist) {
        bestDist = d
        best = other
      }
    }
    return best
  }

  private drawHpBars() {
    this.hpBars.clear()
    for (const u of this.units) {
      if (!u.alive) continue
      const w = u.isHero ? 64 : 18
      const x = u.shape.x - w / 2
      const y = u.shape.y - (u.isHero ? 40 : 14)
      this.hpBars.fillStyle(0x000000, 0.6)
      this.hpBars.fillRect(x - 1, y - 1, w + 2, 4)
      const ratio = Math.max(0, u.hp / u.maxHp)
      this.hpBars.fillStyle(u.side === 'left' ? 0xff4444 : 0x44aaff, 1)
      this.hpBars.fillRect(x, y, w * ratio, 2)
    }
  }

  private checkResult(leftAlive: number, rightAlive: number) {
    if (this.resultText.visible) return
    if (leftAlive === 0 && rightAlive === 0) {
      this.showResult('平局')
    } else if (leftAlive === 0) {
      this.showResult('蓝方胜利')
    } else if (rightAlive === 0) {
      this.showResult('红方胜利')
    }
  }

  private showResult(text: string) {
    this.resultText.setText(text).setVisible(true)
  }
}
