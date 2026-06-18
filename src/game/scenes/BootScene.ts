import Phaser from 'phaser';
import { getPendingMatchConfig } from '../Game.ts';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    this.scene.start('MatchScene', { config: getPendingMatchConfig() });
  }
}
