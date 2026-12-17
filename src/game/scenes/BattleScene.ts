import Phaser from 'phaser'
import { GAME_WIDTH, GAME_HEIGHT } from '../config'
import {
  ROWS,
  COLS,
  GROUND_EXT_COLS,
  GROUND_FAR_ROW,
  GROUND_NEAR_ROW,
  CAMERA_BOUNDS,
  TILE_W,
  projectCell,
  projectPoint,
  rowYAt
} from '../battle/layout'
import { Side, UNIT_BODY_H } from '../battle/placeholderArt'
import { UnitView } from '../battle/UnitView'
import { buildFormation } from '../battle/formation'
import { ensureGrassTile, seededRandom } from '../battle/groundArt'
import { hud, registerPanHandler, resetHud, formatClock, type HudDot } from '../../ui/hudState'

// 相机平移（世界 px / 秒）与平滑系数（越大越跟手）
const CAMERA_PAN_SPEED = 900
const CAMERA_PAN_SMOOTH = 12
const CAMERA_SHIFT_MULTIPLIER = 1.8

// 鼠标靠近视口边缘时的自动滚动：内缩触发区（游戏像素）与最高速度比例（相对 CAMERA_PAN_SPEED）
const CAMERA_EDGE_ZONE = 26
const CAMERA_EDGE_SPEED_RATIO = 0.8

// 相机边界缓冲：可活动范围在 CAMERA_BOUNDS 基础上再外扩一点，贴边时不至于“急停”
const CAMERA_BOUNDS_BUFFER = 36

// 每侧单位数量（100 v 100）
const UNITS_PER_SIDE = 100

// 对局倒计时（秒）：时间到按剩余兵力判胜
const BATTLE_TIME_LIMIT_SEC = 120

// 屏幕外剔除的视口余量（单位脚底锚点在身体底部，头顶/血条向上伸出，所以上方余量更大）
const CULL_MARGIN_X = 140
const CULL_MARGIN_TOP = 200
const CULL_MARGIN_BOTTOM = 80

// 图层深度（单位深度取其投影后的脚底 y，约为 100 ~ 1100）
const DEPTH_SKY = -30000
const DEPTH_HILLS = -20000
const DEPTH_GROUND = -10000
const DEPTH_HAZE = -9500

// 棋盘外侧草地向近处继续延伸的行数（保证相机滚到底部不露底）
const GROUND_EXT_ROWS = 3

interface Cell { row: number; col: number }

interface Unit {
  view: UnitView          // 视图（精灵 + 动画 + 受击闪白 + 雾色），锚点在脚底
  hp: number
  maxHp: number
  side: Side
  attackCooldown: number
  isHero: boolean
  alive: boolean
  cell: Cell
  moving: boolean
  moveFrom: Cell
  moveTo: Cell
  moveProgress: number
}

// 透视棋盘战场：固定透视投影 + 可平移相机
export class BattleScene extends Phaser.Scene {
  private units: Unit[] = []
  private hpBars!: Phaser.GameObjects.Graphics
  private grid: (Unit | null)[][] = []
  private gridLines!: Phaser.GameObjects.Graphics
  // 行分桶：每个 tick 重建，供同排寻敌 / 换行寻敌 O(1) 查询
  private buckets: Record<Side, Unit[][]> = { left: [], right: [] }

  // 相机控制
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys
  private wasd?: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>
  private shiftKey?: Phaser.Input.Keyboard.Key
  private gridKey?: Phaser.Input.Keyboard.Key
  private targetScroll = new Phaser.Math.Vector2()
  private camBounds = new Phaser.Geom.Rectangle(
    CAMERA_BOUNDS.x,
    CAMERA_BOUNDS.y,
    CAMERA_BOUNDS.width,
    CAMERA_BOUNDS.height
  )
  // 鼠标拖拽平移：按下时的指针位置与目标镜头位置
  private dragging = false
  private dragStart = { pointerX: 0, pointerY: 0, scrollX: 0, scrollY: 0 }
  // 指针在画布内的位置（边缘滚动用）；指针移出画布（含移到 HUD 上）时为 false
  private pointerInside = false
  private pointerX = 0
  private pointerY = 0

  // 对局进度 / 倒计时
  private startedAt = 0
  private finished = false
  private timeLimitSec = BATTLE_TIME_LIMIT_SEC

  constructor() {
    super('BattleScene')
  }

  create() {
    this.drawSky()
    this.drawFarHills()
    this.drawGround()

    for (let r = 0; r < ROWS; r++) {
      this.grid[r] = []
      for (let c = 0; c < COLS; c++) this.grid[r][c] = null
    }
    this.buckets.left = Array.from({ length: ROWS }, () => [])
    this.buckets.right = Array.from({ length: ROWS }, () => [])

    this.hpBars = this.add.graphics().setDepth(100000)

    this.spawnSide('left')
    this.spawnSide('right')

    this.setupCamera()
    this.setupKeys()
    this.setupPointer()

    // HUD 初始状态（顶部血条 / 兵力 / 倒计时 / 小地图）
    this.startedAt = this.time.now
    resetHud(UNITS_PER_SIDE, this.timeLimitSec, {
      x: this.camBounds.x,
      y: this.camBounds.y,
      w: this.camBounds.width,
      h: this.camBounds.height
    })
    hud.camera = { x: this.targetScroll.x, y: this.targetScroll.y, w: GAME_WIDTH, h: GAME_HEIGHT }

    this.time.addEvent({
      delay: 100,
      loop: true,
      callback: this.tick,
      callbackScope: this
    })
  }

  // ===== 相机：限界（含边界缓冲）+ 方向键 / WASD / 鼠标边缘滚动 / 拖拽 平滑平移 =====
  private setupCamera() {
    // 在基础活动范围外再扩一圈缓冲，避免贴边急停
    const b = CAMERA_BOUNDS_BUFFER
    this.camBounds.setTo(
      CAMERA_BOUNDS.x - b,
      CAMERA_BOUNDS.y - b,
      CAMERA_BOUNDS.width + b * 2,
      CAMERA_BOUNDS.height + b * 2
    )
    const cam = this.cameras.main
    cam.setBounds(this.camBounds.x, this.camBounds.y, this.camBounds.width, this.camBounds.height)
    // 初始视角：对准第 8 行附近的两军阵前
    cam.centerOn(0, rowYAt(8))
    this.targetScroll.set(cam.scrollX, cam.scrollY)
    this.clampTarget()
    cam.setScroll(this.targetScroll.x, this.targetScroll.y)

    // 小地图点击/拖拽跳转：HUD → 场景
    registerPanHandler((worldX, worldY) => {
      this.targetScroll.set(worldX - GAME_WIDTH / 2, worldY - GAME_HEIGHT / 2)
      this.clampTarget()
    })
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => registerPanHandler(null))
  }

  // 目标镜头位置限制在相机边界（含缓冲）内
  private clampTarget() {
    this.targetScroll.x = Phaser.Math.Clamp(
      this.targetScroll.x, this.camBounds.x, this.camBounds.right - GAME_WIDTH
    )
    this.targetScroll.y = Phaser.Math.Clamp(
      this.targetScroll.y, this.camBounds.y, this.camBounds.bottom - GAME_HEIGHT
    )
  }

  // 指针靠近视口某条边的滚动强度：-1..1（越靠边越大，离开触发区为 0）
  private edgeFactor(pos: number, size: number): number {
    if (pos < CAMERA_EDGE_ZONE) return -(1 - pos / CAMERA_EDGE_ZONE)
    if (pos > size - CAMERA_EDGE_ZONE) return (pos - (size - CAMERA_EDGE_ZONE)) / CAMERA_EDGE_ZONE
    return 0
  }

  private setupKeys() {
    const kb = this.input.keyboard
    if (!kb) return
    // createCursorKeys / addKeys 默认会 preventDefault，方向键不会导致页面滚动
    this.cursors = kb.createCursorKeys()
    this.wasd = kb.addKeys('W,A,S,D') as Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>
    this.shiftKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT)
    this.gridKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.G)
  }

  private setupPointer() {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown)
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove)
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp)
    this.input.on(Phaser.Input.Events.GAME_OUT, this.onPointerOut)
  }

  private onPointerDown = (p: Phaser.Input.Pointer) => {
    if (!p.leftButtonDown()) return
    this.dragging = true
    this.dragStart.pointerX = p.x
    this.dragStart.pointerY = p.y
    this.dragStart.scrollX = this.targetScroll.x
    this.dragStart.scrollY = this.targetScroll.y
  }

  private onPointerMove = (p: Phaser.Input.Pointer) => {
    this.pointerInside = true
    this.pointerX = p.x
    this.pointerY = p.y
    if (!this.dragging) return
    // 拖拽平移：抓取画面，内容跟随指针移动
    this.targetScroll.set(
      this.dragStart.scrollX - (p.x - this.dragStart.pointerX),
      this.dragStart.scrollY - (p.y - this.dragStart.pointerY)
    )
    this.clampTarget()
  }

  private onPointerUp = () => {
    this.dragging = false
  }

  private onPointerOut = () => {
    this.pointerInside = false
    this.dragging = false
  }

  update(_time: number, delta: number) {
    if (!this.cursors || !this.wasd || !this.shiftKey) return
    if (this.gridKey && Phaser.Input.Keyboard.JustDown(this.gridKey)) {
      this.gridLines.setVisible(!this.gridLines.visible)
    }
    const dt = Math.min(delta, 50) / 1000

    // 键盘方向输入
    let moveX = 0
    let moveY = 0
    if (this.cursors.left.isDown || this.wasd.A.isDown) moveX -= 1
    if (this.cursors.right.isDown || this.wasd.D.isDown) moveX += 1
    if (this.cursors.up.isDown || this.wasd.W.isDown) moveY -= 1
    if (this.cursors.down.isDown || this.wasd.S.isDown) moveY += 1

    // 鼠标贴近视口边缘自动滚动（拖拽中不触发）
    if (!this.dragging && this.pointerInside) {
      moveX += this.edgeFactor(this.pointerX, GAME_WIDTH) * CAMERA_EDGE_SPEED_RATIO
      moveY += this.edgeFactor(this.pointerY, GAME_HEIGHT) * CAMERA_EDGE_SPEED_RATIO
    }

    if (!this.dragging) {
      const len = Math.hypot(moveX, moveY)
      if (len > 0) {
        const speed = CAMERA_PAN_SPEED * (this.shiftKey.isDown ? CAMERA_SHIFT_MULTIPLIER : 1)
        const scale = len > 1 ? 1 / len : 1
        this.targetScroll.x += moveX * scale * speed * dt
        this.targetScroll.y += moveY * scale * speed * dt
      }
    }
    this.clampTarget()

    // 平滑追随目标（指数阻尼，帧率无关）
    const cam = this.cameras.main
    const t = 1 - Math.exp(-CAMERA_PAN_SMOOTH * dt)
    cam.scrollX = Phaser.Math.Linear(cam.scrollX, this.targetScroll.x, t)
    cam.scrollY = Phaser.Math.Linear(cam.scrollY, this.targetScroll.y, t)

    this.updateCulling(cam)
    this.updateHudCamera(cam)
  }

  // 相机视野框 → HUD（小地图用），只在位置变化时写入，避免无意义触发响应式更新
  private updateHudCamera(cam: Phaser.Cameras.Scene2D.Camera) {
    const c = hud.camera
    if (Math.abs(c.x - cam.scrollX) < 0.01 && Math.abs(c.y - cam.scrollY) < 0.01) return
    c.x = cam.scrollX
    c.y = cam.scrollY
    c.w = cam.width
    c.h = cam.height
  }

  // 屏幕外剔除：只切 Sprite 可见性，不销毁对象；相机平移时逐帧更新
  private updateCulling(cam: Phaser.Cameras.Scene2D.Camera) {
    const left = cam.scrollX - CULL_MARGIN_X
    const right = cam.scrollX + cam.width + CULL_MARGIN_X
    const top = cam.scrollY - CULL_MARGIN_TOP
    const bottom = cam.scrollY + cam.height + CULL_MARGIN_BOTTOM
    for (const u of this.units) {
      if (!u.alive) continue
      const v = u.view
      v.setCulled(v.x < left || v.x > right || v.y < top || v.y > bottom)
    }
  }

  // ===== 背景层 =====
  // 天空：固定屏幕（无穷远），不随镜头移动
  private drawSky() {
    const sky = this.add.graphics().setScrollFactor(0).setDepth(DEPTH_SKY)
    const colors = [0x2e4763, 0x37546f, 0x42627e, 0x4f728e, 0x5e839f, 0x7093ad, 0x86a3ba]
    const bandH = GAME_HEIGHT / colors.length
    colors.forEach((color, i) => {
      sky.fillStyle(color, 1)
      sky.fillRect(0, i * bandH, GAME_WIDTH, bandH + 1)
    })
  }

  // 远山：scrollFactor < 1，镜头平移时移动更慢，形成视差
  private drawFarHills() {
    const hills = this.add.graphics().setScrollFactor(0.15).setDepth(DEPTH_HILLS)

    hills.fillStyle(0x6b8ea6, 1)
    const far: Array<[number, number, number, number]> = [
      [-260, 228, 520, 120],
      [120, 226, 440, 150],
      [520, 228, 560, 130],
      [940, 226, 520, 150],
      [1300, 228, 420, 120]
    ]
    for (const [cx, baseY, w, h] of far) hills.fillEllipse(cx, baseY, w, h * 2)

    hills.fillStyle(0x56788f, 1)
    const near: Array<[number, number, number, number]> = [
      [-200, 236, 460, 100],
      [220, 234, 520, 120],
      [700, 236, 480, 105],
      [1100, 234, 520, 120]
    ]
    for (const [cx, baseY, w, h] of near) hills.fillEllipse(cx, baseY, w, h * 2)
  }

  // 地面：世界空间，随相机 1:1 移动
  // 用可平铺的草地噪声贴图铺满相机活动范围（替代原来的纯色棋盘格），再叠加透视投影的色斑/草簇/土路
  private drawGround() {
    const tileKey = ensureGrassTile(this)
    const margin = 64
    this.add.tileSprite(
      CAMERA_BOUNDS.x - margin,
      CAMERA_BOUNDS.y - margin,
      CAMERA_BOUNDS.width + margin * 2,
      CAMERA_BOUNDS.height + margin * 2,
      tileKey
    ).setOrigin(0, 0).setDepth(DEPTH_GROUND)

    this.drawGroundDetail()

    // 网格边界线（调试用）：默认隐藏，按 G 显示
    this.gridLines = this.add.graphics().setDepth(DEPTH_GROUND + 2).setVisible(false)
    this.gridLines.lineStyle(1, 0x46583a, 0.28)

    // 行边界线（横向，随透视收窄）
    for (let k = 0; k <= ROWS; k++) {
      const rowPos = k - 0.5
      const a = projectPoint(rowPos, -0.5)
      const b = projectPoint(rowPos, COLS - 0.5)
      this.gridLines.lineBetween(a.x, a.y, b.x, b.y)
    }

    // 列边界线（纵向，逐行段绘制，严格贴合梯形）
    for (let c = 0; c <= COLS; c++) {
      const colPos = c - 0.5
      for (let r = 0; r < ROWS; r++) {
        const a = projectPoint(r - 0.5, colPos)
        const b = projectPoint(r + 0.5, colPos)
        this.gridLines.lineBetween(a.x, a.y, b.x, b.y)
      }
    }

    this.drawFarHaze()
  }

  // 地面细节：中央土路 + 大块色斑 + 草簇（全部按透视投影定位，近大远小）
  private drawGroundDetail() {
    const g = this.add.graphics().setDepth(DEPTH_GROUND + 1)
    const rand = seededRandom(0xdf3c0de)
    const farRow = GROUND_FAR_ROW
    const nearRow = GROUND_NEAR_ROW + GROUND_EXT_ROWS

    // 中央土路：两层半透明梯形形成柔和边缘（替换原来的硬边红色中线）
    const midCol = (COLS - 1) / 2
    this.fillGroundQuad(g, farRow, nearRow, midCol - 1.1, midCol + 1.1, 0x8f8158, 0.1)
    this.fillGroundQuad(g, farRow, nearRow, midCol - 0.55, midCol + 0.55, 0x9c8c60, 0.12)

    // 细节集中在棋盘及近端延伸区域，避免浪费在永远看不到的远处外扩区
    const leftCol = -0.5 - 8
    const rightCol = COLS - 0.5 + 8
    const detailNearRow = GROUND_NEAR_ROW + 2.5
    const detailRowSpan = detailNearRow - farRow
    const colSpan = rightCol - leftCol

    // 大块色斑（深浅草色交替，低对比度）
    const blotchColors = [0x5c7a47, 0x86a363, 0x7a9a5e, 0x8f9c68]
    for (let i = 0; i < 140; i++) {
      const p = projectPoint(farRow + rand() * detailRowSpan, leftCol + rand() * colSpan)
      const radius = (0.45 + rand() * 1.5) * TILE_W * p.scale
      g.fillStyle(blotchColors[Math.floor(rand() * blotchColors.length)], 0.05 + rand() * 0.07)
      g.fillEllipse(p.x, p.y, radius * 2, radius * 0.9)
    }

    // 草簇：小椭圆，近大远小
    for (let i = 0; i < 320; i++) {
      const p = projectPoint(farRow + rand() * detailRowSpan, leftCol + rand() * colSpan)
      const s = (0.1 + rand() * 0.16) * TILE_W * p.scale
      g.fillStyle(rand() < 0.5 ? 0x54713f : 0x93ad72, 0.22 + rand() * 0.2)
      g.fillEllipse(p.x, p.y, s * 2, s * 0.9)
    }
  }

  // 地面远端雾化：几段递减透明度叠加，增强空气透视
  private drawFarHaze() {
    const haze = this.add.graphics().setDepth(DEPTH_HAZE)
    const strips: Array<[number, number, number]> = [
      [GROUND_FAR_ROW, 0.5, 0.42],
      [0.5, 1.5, 0.26],
      [1.5, 2.5, 0.13]
    ]
    const leftCol = -0.5 - GROUND_EXT_COLS
    const rightCol = COLS - 0.5 + GROUND_EXT_COLS
    for (const [topRow, bottomRow, alpha] of strips) {
      const tl = projectPoint(topRow, leftCol)
      const tr = projectPoint(topRow, rightCol)
      const br = projectPoint(bottomRow, rightCol)
      const bl = projectPoint(bottomRow, leftCol)
      haze.fillStyle(0xb9c9d8, alpha)
      haze.beginPath()
      haze.moveTo(tl.x, tl.y)
      haze.lineTo(tr.x, tr.y)
      haze.lineTo(br.x, br.y)
      haze.lineTo(bl.x, bl.y)
      haze.closePath()
      haze.fillPath()
    }
  }

  private fillGroundQuad(
    g: Phaser.GameObjects.Graphics,
    topRowPos: number,
    bottomRowPos: number,
    leftColPos: number,
    rightColPos: number,
    color: number,
    alpha = 1
  ) {
    const tl = projectPoint(topRowPos, leftColPos)
    const tr = projectPoint(topRowPos, rightColPos)
    const br = projectPoint(bottomRowPos, rightColPos)
    const bl = projectPoint(bottomRowPos, leftColPos)
    g.fillStyle(color, alpha)
    g.beginPath()
    g.moveTo(tl.x, tl.y)
    g.lineTo(tr.x, tr.y)
    g.lineTo(br.x, br.y)
    g.lineTo(bl.x, bl.y)
    g.closePath()
    g.fillPath()
  }

  // ===== 出生与单位视图 =====
  // 两侧各 100 人：阵型由 buildFormation 生成（1 名武将 + 99 名士兵，左右镜像）
  private spawnSide(side: Side) {
    for (const slot of buildFormation(side, UNITS_PER_SIDE)) {
      this.spawnUnit(side, slot.row, slot.col, slot.isHero)
    }
  }

  private spawnUnit(side: Side, row: number, col: number, isHero: boolean) {
    const { x, y, scale } = projectCell(row, col)
    const view = new UnitView(this, side, isHero ? 'hero' : 'soldier', x, y, scale)
    const hp = isHero ? 400 : 60
    const u: Unit = {
      view,
      hp,
      maxHp: hp,
      side,
      attackCooldown: 0,
      isHero,
      alive: true,
      cell: { row, col },
      moving: false,
      moveFrom: { row, col },
      moveTo: { row, col },
      moveProgress: 0
    }
    this.units.push(u)
    this.grid[row][col] = u
  }

  // ===== 战斗主循环 =====
  private tick = () => {
    const dt = 0.1
    const now = this.time.now

    // 行分桶：按行重建（O(n)），之后同排寻敌 / 换行寻敌只查对应行的桶
    for (let r = 0; r < ROWS; r++) {
      this.buckets.left[r].length = 0
      this.buckets.right[r].length = 0
    }
    for (const u of this.units) {
      if (!u.alive) continue
      this.buckets[u.side][u.cell.row].push(u)
    }

    for (const u of this.units) {
      if (!u.alive) continue
      u.attackCooldown = Math.max(0, u.attackCooldown - dt)
      u.view.update(now)

      // 移动中：插值更新位置（投影坐标 + 透视缩放）
      if (u.moving) {
        u.moveProgress += dt * 3
        const from = projectCell(u.moveFrom.row, u.moveFrom.col)
        const to = projectCell(u.moveTo.row, u.moveTo.col)
        if (u.moveProgress >= 1) {
          u.moveProgress = 1
          u.moving = false
          this.grid[u.moveFrom.row][u.moveFrom.col] = null
          u.cell = { ...u.moveTo }
          this.grid[u.cell.row][u.cell.col] = u
          // 到达新行：重算雾色档位，并结束行走动画
          u.view.updateFog(to.scale)
          u.view.setMoving(false)
        }
        const p = u.moveProgress
        u.view.setProjection(
          from.x + (to.x - from.x) * p,
          from.y + (to.y - from.y) * p,
          from.scale + (to.scale - from.scale) * p
        )
        continue
      }

      const target = this.findTargetInRow(u)
      if (target) {
        const dirSign = u.side === 'left' ? 1 : -1
        const frontCol = u.cell.col + dirSign
        const isAdjacent = target.cell.col === frontCol && target.cell.row === u.cell.row
        if (isAdjacent && u.attackCooldown <= 0) {
          this.attack(u, target)
        } else if (!isAdjacent) {
          this.tryMoveForward(u)
        }
      } else {
        this.trySeekOtherRow(u)
      }
    }

    // 按投影后的脚底 y 排序（y 越大 = 越近 = 画在上层）
    for (const u of this.units) {
      if (u.alive) u.view.setDepth(u.view.y)
    }
    this.drawHpBars()
    // HUD 快照在本 tick 战斗结算之后统计（兵力 / 总血量 / 小地图光点 / 倒计时），
    // 保证 HUD 与场景实际存活状态同 tick 一致
    const { leftAlive, rightAlive } = this.updateHud(now)
    this.checkResult(leftAlive, rightAlive)
  }

  // 同排寻敌：只遍历敌方在本行的分桶（桶为本 tick 开始时重建，可能含本 tick 内已阵亡的单位，需再判 alive）
  private findTargetInRow(u: Unit): Unit | null {
    const enemySide: Side = u.side === 'left' ? 'right' : 'left'
    const bucket = this.buckets[enemySide][u.cell.row]
    let best: Unit | null = null
    let bestColDist = Infinity
    for (const other of bucket) {
      if (!other.alive) continue
      const cd = Math.abs(other.cell.col - u.cell.col)
      if (cd < bestColDist) {
        bestColDist = cd
        best = other
      }
    }
    return best
  }

  private isBlocked(u: Unit, row: number, col: number): boolean {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true
    const occ = this.grid[row][col]
    if (!occ || !occ.alive) return false
    if (occ === u) return false
    return true
  }

  private tryMoveForward(u: Unit): boolean {
    const dirSign = u.side === 'left' ? 1 : -1
    const nextCol = u.cell.col + dirSign
    if (nextCol < 0 || nextCol >= COLS) return false
    if (this.isBlocked(u, u.cell.row, nextCol)) return false
    this.startMove(u, u.cell.row, nextCol)
    return true
  }

  private trySeekOtherRow(u: Unit) {
    if (this.tryMoveForward(u)) return
    const enemySide: Side = u.side === 'left' ? 'right' : 'left'
    const tryRows = [u.cell.row + 1, u.cell.row - 1]
    for (const tr of tryRows) {
      if (tr < 0 || tr >= ROWS) continue
      const hasEnemy = this.buckets[enemySide][tr].some(o => o.alive)
      if (!hasEnemy) continue
      if (!this.isBlocked(u, tr, u.cell.col)) {
        this.startMove(u, tr, u.cell.col)
        return
      }
    }
  }

  private startMove(u: Unit, toRow: number, toCol: number) {
    u.moveFrom = { ...u.cell }
    u.moveTo = { row: toRow, col: toCol }
    u.moveProgress = 0
    u.moving = true
    u.view.setMoving(true)
    this.grid[toRow][toCol] = u
  }

  private attack(attacker: Unit, target: Unit) {
    const dmg = attacker.isHero ? 120 : 35
    target.hp -= dmg
    attacker.attackCooldown = attacker.isHero ? 1.2 : 0.8
    attacker.view.playAttack()
    if (target.hp <= 0) {
      target.alive = false
      target.view.playDead()
      this.grid[target.cell.row][target.cell.col] = null
    } else {
      // 受击反馈：FILL 模式闪白 + 后仰帧
      target.view.flashHit(this.time.now)
      target.view.playHit()
    }
  }

  private drawHpBars() {
    this.hpBars.clear()
    for (const u of this.units) {
      if (!u.alive) continue
      // 屏幕外剔除的单位不画血条
      if (!u.view.isVisible) continue
      // 小兵只在受伤后显示血条；武将血条始终保留
      if (!u.isHero && u.hp >= u.maxHp) continue
      const w = 22 * u.view.scale
      const x = u.view.x - w / 2
      // 血条在头顶上方（头顶 = 脚位 y - UNIT_BODY_H * scale）
      const y = u.view.y - UNIT_BODY_H * u.view.scale - 6
      this.hpBars.fillStyle(0x000000, 0.6)
      this.hpBars.fillRect(x - 1, y - 1, w + 2, 4)
      const ratio = Math.max(0, u.hp / u.maxHp)
      this.hpBars.fillStyle(u.side === 'left' ? 0xff4444 : 0x44aaff, 1)
      this.hpBars.fillRect(x, y, w * ratio, 2)
    }
  }

  // 每 tick 把战斗快照写入 Vue HUD 状态，并推进倒计时；返回本 tick 结束时的存活兵力
  private updateHud(now: number): { leftAlive: number; rightAlive: number } {
    let leftAlive = 0
    let rightAlive = 0
    let leftHp = 0
    let leftMaxHp = 0
    let rightHp = 0
    let rightMaxHp = 0
    const dots: HudDot[] = []
    for (const u of this.units) {
      if (!u.alive) continue
      if (u.side === 'left') {
        leftAlive++
        leftHp += u.hp
        leftMaxHp += u.maxHp
      } else {
        rightAlive++
        rightHp += u.hp
        rightMaxHp += u.maxHp
      }
      dots.push({ x: u.view.x, y: u.view.y, side: u.side, hero: u.isHero })
    }

    const l = hud.left
    l.alive = leftAlive
    l.total = UNITS_PER_SIDE
    l.hp = Math.max(0, Math.round(leftHp))
    l.maxHp = leftMaxHp
    l.hpRatio = leftMaxHp > 0 ? Math.max(0, leftHp) / leftMaxHp : 0

    const r = hud.right
    r.alive = rightAlive
    r.total = UNITS_PER_SIDE
    r.hp = Math.max(0, Math.round(rightHp))
    r.maxHp = rightMaxHp
    r.hpRatio = rightMaxHp > 0 ? Math.max(0, rightHp) / rightMaxHp : 0

    // 小地图光点：存活单位的投影位置
    hud.dots = dots

    if (!this.finished) {
      const elapsed = Math.max(0, (now - this.startedAt) / 1000)
      hud.elapsedSec = elapsed
      hud.remainSec = Math.max(0, this.timeLimitSec - elapsed)

      // 倒计时结束：按剩余兵力判胜（相同则平局）
      if (hud.remainSec <= 0) {
        if (leftAlive > rightAlive) this.showResult('红方胜利', leftAlive, rightAlive)
        else if (rightAlive > leftAlive) this.showResult('蓝方胜利', leftAlive, rightAlive)
        else this.showResult('平局', leftAlive, rightAlive)
      }
    }
    return { leftAlive, rightAlive }
  }

  private checkResult(leftAlive: number, rightAlive: number) {
    if (this.finished) return
    if (leftAlive === 0 && rightAlive === 0) this.showResult('平局', leftAlive, rightAlive)
    else if (leftAlive === 0) this.showResult('蓝方胜利', leftAlive, rightAlive)
    else if (rightAlive === 0) this.showResult('红方胜利', leftAlive, rightAlive)
  }

  // 结算：写入 HUD（Vue 居中横幅），冻结倒计时
  private showResult(text: string, leftAlive: number, rightAlive: number) {
    if (this.finished) return
    this.finished = true
    const elapsed = Math.min(
      Math.max(0, (this.time.now - this.startedAt) / 1000),
      this.timeLimitSec
    )
    hud.elapsedSec = elapsed
    hud.remainSec = Math.max(0, this.timeLimitSec - elapsed)
    hud.resultText = text
    hud.resultSub = `红方 ${leftAlive} 人 · 蓝方 ${rightAlive} 人 · 用时 ${formatClock(elapsed)}`
    hud.phase = 'finished'
  }
}





