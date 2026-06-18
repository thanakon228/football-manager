import Phaser from 'phaser';
import type { MatchTeamInput } from '../data/types.ts';
import { BootScene } from './scenes/BootScene.ts';
import { MatchScene } from './scenes/MatchScene.ts';

export interface MatchLaunchConfig {
  home: MatchTeamInput;
  away: MatchTeamInput;
  onFinish: (homeScore: number, awayScore: number) => void;
}

let activeGame: Phaser.Game | null = null;
let pendingMatchConfig: MatchLaunchConfig | null = null;

/** Must be set before `new Phaser.Game()` — scenes boot synchronously. */
export function getPendingMatchConfig(): MatchLaunchConfig | null {
  return pendingMatchConfig;
}

export function startMatch(parent: HTMLElement, config: MatchLaunchConfig): void {
  destroyMatch();
  pendingMatchConfig = config;

  activeGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 900,
    height: 580,
    backgroundColor: '#0d1b2a',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, MatchScene],
    physics: {
      default: 'arcade',
      arcade: { debug: false },
    },
  });
}

export function destroyMatch(): void {
  if (activeGame) {
    activeGame.destroy(true);
    activeGame = null;
  }
  pendingMatchConfig = null;
}

export function getActiveGame(): Phaser.Game | null {
  return activeGame;
}
