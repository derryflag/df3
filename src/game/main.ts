import Phaser from 'phaser'
import { gameConfig } from './config'
import { BootScene } from './scenes/BootScene'
import { BattleScene } from './scenes/BattleScene'

let game: Phaser.Game | null = null

export function startGame(parent: HTMLElement) {
  if (game) return
  const config: Phaser.Types.Core.GameConfig = {
    ...gameConfig,
    parent,
    scene: [BootScene, BattleScene]
  }
  game = new Phaser.Game(config)
  // 开发态调试句柄（生产构建会被摇掉）：供自动化冒烟脚本读取场景 / 贴图状态
  if (import.meta.env.DEV) {
    (window as unknown as { __df3Game?: Phaser.Game }).__df3Game = game
  }
}

export function destroyGame() {
  if (game) {
    game.destroy(true)
    game = null
    if (import.meta.env.DEV) {
      delete (window as unknown as { __df3Game?: Phaser.Game }).__df3Game
    }
  }
}
