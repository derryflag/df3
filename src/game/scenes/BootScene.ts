import Phaser from 'phaser'

// 启动场景：未来用来加载资源，目前直接进入战斗
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene')
  }

  create() {
    this.scene.start('BattleScene')
  }
}
