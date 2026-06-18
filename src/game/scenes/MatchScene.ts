import Phaser from 'phaser';
import { playstyleShort } from '../../data/playstyles.ts';
import type { Playstyle } from '../../data/types.ts';
import type { MatchLaunchConfig } from '../Game.ts';
import { getPendingMatchConfig } from '../Game.ts';
import { MatchEngine, PITCH_H, PITCH_W } from '../match/MatchEngine.ts';

interface MatchSceneData {
  config?: MatchLaunchConfig | null;
}

export class MatchScene extends Phaser.Scene {
  private engine!: MatchEngine;
  private config!: MatchLaunchConfig;
  private playerSprites = new Map<string, Phaser.GameObjects.Arc>();
  private playerLabels = new Map<string, Phaser.GameObjects.Text>();
  private ballSprite!: Phaser.GameObjects.Arc;
  private hudText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private messageBar!: Phaser.GameObjects.Graphics;
  private speed = 1 as 1 | 2 | 4;
  private finished = false;

  constructor() {
    super('MatchScene');
  }

  create(data: MatchSceneData = {}): void {
    const config = data.config ?? getPendingMatchConfig();
    if (!config?.home || !config?.away) {
      console.error('MatchScene: missing match config');
      return;
    }
    this.config = config;

    this.engine = new MatchEngine(this.config.home, this.config.away);
    this.drawPitch();
    this.createPlayers();
    this.createBall();
    this.createHud();
    this.createControls();
  }

  update(_time: number, delta: number): void {
    this.engine.setSpeed(this.speed);
    this.engine.update(delta);

    const snap = this.engine.getSnapshot();
    this.syncSprites(snap);
    this.hudText.setText(
      `${this.config.home.name} ${snap.homeScore} - ${snap.awayScore} ${this.config.away.name}\n${snap.minute}'`,
    );
    this.messageText.setText(snap.message);

    if (snap.phase === 'finished' && !this.finished) {
      this.finished = true;
      this.time.delayedCall(1200, () => {
        this.config.onFinish(snap.homeScore, snap.awayScore);
      });
    }
  }

  private drawPitch(): void {
    const ox = (this.scale.width - PITCH_W) / 2;
    const oy = 40;

    const g = this.add.graphics();
    g.fillStyle(0x2d6a4f, 1);
    g.fillRect(ox, oy, PITCH_W, PITCH_H);
    g.lineStyle(2, 0xffffff, 0.85);

    g.strokeRect(ox, oy, PITCH_W, PITCH_H);
    g.strokeCircle(ox + PITCH_W / 2, oy + PITCH_H / 2, 60);
    g.lineBetween(ox + PITCH_W / 2, oy, ox + PITCH_W / 2, oy + PITCH_H);

    const goalY = oy + PITCH_H / 2;
    g.lineBetween(ox, goalY - 45, ox, goalY + 45);
    g.lineBetween(ox + PITCH_W, goalY - 45, ox + PITCH_W, goalY + 45);

    g.fillStyle(0xffffff, 0.08);
    g.fillRect(ox, goalY - 45, 16, 90);
    g.fillRect(ox + PITCH_W - 16, goalY - 45, 16, 90);
  }

  private pitchOffset(): { ox: number; oy: number } {
    return { ox: (this.scale.width - PITCH_W) / 2, oy: 40 };
  }

  private createPlayers(): void {
    const snap = this.engine.getSnapshot();
    for (const p of snap.players) {
      const color = p.teamIndex === 0 ? this.config.home.color : this.config.away.color;
      const { ox, oy } = this.pitchOffset();
      const radius = p.role === 'GK' ? 14 : 11;
      const circle = this.add.circle(
        ox + p.x,
        oy + p.y,
        radius,
        Phaser.Display.Color.HexStringToColor(color).color,
      );
      circle.setStrokeStyle(2, this.playstyleColor(p.playstyle), 0.95);
      this.playerSprites.set(p.id, circle);

      const label = this.add.text(ox + p.x, oy + p.y - radius - 4, playstyleShort(p.playstyle), {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '9px',
        color: '#ffffff',
        backgroundColor: '#00000088',
        padding: { x: 3, y: 1 },
      }).setOrigin(0.5, 1);
      this.playerLabels.set(p.id, label);
    }
  }

  private playstyleColor(style: Playstyle): number {
    const map: Record<Playstyle, number> = {
      Speedster: 0xffd166,
      Playmaker: 0x4cc9f0,
      TargetMan: 0xf4a261,
      Poacher: 0xe63946,
      BallWinner: 0x2a9d8f,
      Anchor: 0x778da9,
      Fullback: 0x90be6d,
      ShotStopper: 0xffffff,
    };
    return map[style];
  }

  private createBall(): void {
    const { ox, oy } = this.pitchOffset();
    this.ballSprite = this.add.circle(ox + PITCH_W / 2, oy + PITCH_H / 2, 6, 0xffffff);
  }

  private createHud(): void {
    this.hudText = this.add.text(16, 8, '', {
      fontFamily: 'system-ui, sans-serif',
      fontSize: '18px',
      color: '#ffffff',
    });

    const barY = this.scale.height - 78;
    this.messageBar = this.add.graphics();
    this.messageBar.fillStyle(0x0d1b2a, 0.92);
    this.messageBar.fillRect(0, barY, this.scale.width, 78);
    this.messageBar.lineStyle(1, 0xffffff, 0.08);
    this.messageBar.lineBetween(0, barY, this.scale.width, barY);

    this.messageText = this.add
      .text(this.scale.width / 2, barY + 10, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        color: '#e0e1dd',
        fontStyle: 'bold',
        align: 'center',
        wordWrap: { width: this.scale.width - 40 },
      })
      .setOrigin(0.5, 0);
  }

  private createControls(): void {
    const makeBtn = (x: number, label: string, onClick: () => void) => {
      const btn = this.add.text(x, this.scale.height - 28, label, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
        color: '#0d1b2a',
        backgroundColor: '#a8dadc',
        padding: { x: 12, y: 6 },
      }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      btn.on('pointerdown', onClick);
      return btn;
    };

    makeBtn(this.scale.width * 0.25, 'x1', () => { this.speed = 1; });
    makeBtn(this.scale.width * 0.4, 'x2', () => { this.speed = 2; });
    makeBtn(this.scale.width * 0.55, 'x4', () => { this.speed = 4; });
    makeBtn(this.scale.width * 0.78, 'Skip', () => {
      if (!this.finished) {
        const snap = this.engine.getSnapshot();
        this.finished = true;
        this.config.onFinish(snap.homeScore, snap.awayScore);
      }
    });
  }

  private syncSprites(snap: ReturnType<MatchEngine['getSnapshot']>): void {
    const { ox, oy } = this.pitchOffset();
    const carrierId = snap.ball.ownerId;
    for (const p of snap.players) {
      const sprite = this.playerSprites.get(p.id);
      const label = this.playerLabels.get(p.id);
      const radius = p.role === 'GK' ? 14 : 11;
      sprite?.setPosition(ox + p.x, oy + p.y);
      label?.setPosition(ox + p.x, oy + p.y - radius - 4);
      if (sprite) {
        sprite.setRadius(carrierId === p.id ? radius + 2 : radius);
        sprite.setStrokeStyle(2, this.playstyleColor(p.playstyle), carrierId === p.id ? 1 : 0.85);
      }
    }
    this.ballSprite.setPosition(ox + snap.ball.x, oy + snap.ball.y);

    const isFree = snap.ball.free;
    const speed = Math.hypot(snap.ball.vx, snap.ball.vy);
    this.ballSprite.setRadius(isFree && speed > 50 ? 7 : 6);
    this.ballSprite.setFillStyle(isFree ? 0xffffff : 0xfff3b0);
  }
}
