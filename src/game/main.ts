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
}

export function destroyGame() {
  if (game) {
    game.destroy(true)
    game = null
  }
}
