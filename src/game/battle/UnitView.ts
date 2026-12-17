import Phaser from 'phaser'
import {
  ensureUnitAnims,
  fogLevelAtScale,
  Side,
  UnitAnim,
  UnitAnimSet,
  UnitKind,
  UNIT_ORIGIN_Y
} from './placeholderArt'

// 受击闪白持续时间（ms）
const HIT_FLASH_MS = 140

// 单位视图：只负责“怎么画”（贴图 / 动画 / 受击闪白 / 空气透视雾色），
// 不含格子坐标与战斗逻辑；逻辑层通过 setProjection / setMoving / playXxx 驱动它。
export class UnitView {
  readonly sprite: Phaser.GameObjects.Sprite
  private readonly scene: Phaser.Scene
  private readonly side: Side
  private readonly kind: UnitKind
  private animSet: UnitAnimSet
  private fogLevel: number
  private baseAnim: 'idle' | 'walk' = 'idle'
  private currentAnim: UnitAnim = 'idle'
  private hitFlashUntil = 0
  private dead = false
  private culled = false

  constructor(scene: Phaser.Scene, side: Side, kind: UnitKind, x: number, y: number, scale: number) {
    this.scene = scene
    this.side = side
    this.kind = kind
    this.fogLevel = fogLevelAtScale(scale)
    this.animSet = ensureUnitAnims(scene, side, kind, this.fogLevel)

    this.sprite = scene.add.sprite(x, y, this.animSet.sheetKey, 'idle_0')
    this.sprite.setOrigin(0.5, UNIT_ORIGIN_Y)
    // 占位贴图默认朝右；右军（向 -x 前进）水平镜像
    this.sprite.setFlipX(side === 'right')
    this.sprite.setScale(scale)
    this.sprite.setDepth(y)
    this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, this.handleAnimComplete)
    this.playAnim('idle', true)
  }

  get x(): number {
    return this.sprite.x
  }

  get y(): number {
    return this.sprite.y
  }

  get scale(): number {
    return this.sprite.scale
  }

  // 投影位置 / 缩放（移动插值每帧调用）
  setProjection(x: number, y: number, scale: number): void {
    this.sprite.setPosition(x, y)
    this.sprite.setScale(scale)
  }

  setDepth(depth: number): void {
    this.sprite.setDepth(depth)
  }

  // 行走 / 待机切换；攻击、受击等一次性动画播完会回到这个“基准动画”
  setMoving(moving: boolean): void {
    if (this.dead) return
    const next = moving ? 'walk' : 'idle'
    if (this.baseAnim === next) return
    this.baseAnim = next
    if (this.currentAnim === 'idle' || this.currentAnim === 'walk') {
      this.playAnim(next, true)
    }
  }

  playAttack(): void {
    if (this.dead) return
    this.playAnim('attack')
  }

  playHit(): void {
    if (this.dead) return
    this.playAnim('hit')
  }

  playDead(): void {
    if (this.dead) return
    this.dead = true
    this.culled = false
    // 即使死亡时处于屏幕外剔除状态，也恢复可见让死亡动画/淡出正常进行
    this.sprite.setVisible(true)
    this.hitFlashUntil = 0
    this.sprite.clearTint()
    this.playAnim('dead')
  }

  // 屏幕外剔除：只切可见性，不销毁对象；死亡后的可见性由 playDead 流程接管
  setCulled(culled: boolean): void {
    if (this.dead) return
    if (this.culled === culled) return
    this.culled = culled
    this.sprite.setVisible(!culled)
  }

  get isVisible(): boolean {
    return this.sprite.visible
  }

  // 受击闪白：v4 用 FILL 模式把贴图颜色整体替换为纯白（保留 alpha 轮廓）
  flashHit(now: number): void {
    if (this.dead) return
    this.hitFlashUntil = now + HIT_FLASH_MS
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)
  }

  // 每帧/每 tick 调用：闪白到期后恢复原色（clearTint 会同时把 tintMode 复原为 MULTIPLY）
  update(now: number): void {
    if (this.hitFlashUntil !== 0 && now >= this.hitFlashUntil) {
      this.hitFlashUntil = 0
      this.sprite.clearTint()
    }
  }

  // 行变化（缩放变化）时重算雾色档位；档位变了就换到对应档位的贴图/动画集
  updateFog(scale: number): void {
    if (this.dead) return
    const level = fogLevelAtScale(scale)
    if (level === this.fogLevel) return
    this.fogLevel = level
    this.animSet = ensureUnitAnims(this.scene, this.side, this.kind, level)
    // 先切到新贴图的当前帧，再重播当前动画（同一帧内完成，不会闪出整张图集）
    this.sprite.setTexture(this.animSet.sheetKey, `${this.currentAnim}_0`)
    this.playAnim(this.currentAnim)
  }

  private playAnim(anim: UnitAnim, ignoreIfPlaying = false): void {
    this.currentAnim = anim
    this.sprite.play(this.animSet.animKeys[anim], ignoreIfPlaying)
  }

  private handleAnimComplete = (anim: Phaser.Animations.Animation): void => {
    if (this.dead) {
      if (anim.key === this.animSet.animKeys.dead) {
        // 死亡动画播完：淡出后隐藏
        this.scene.tweens.add({
          targets: this.sprite,
          alpha: 0,
          duration: 420,
          ease: 'Quad.easeIn',
          onComplete: () => this.sprite.setVisible(false)
        })
      }
      return
    }
    if (anim.key === this.animSet.animKeys.attack || anim.key === this.animSet.animKeys.hit) {
      this.playAnim(this.baseAnim, true)
    }
  }
}
