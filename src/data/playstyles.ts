import type { Playstyle, Player, Position } from './types.ts';
import { pickOne } from '../utils/random.ts';

export interface PlaystyleBehavior {
  /** 0–1 โอกาสไล่บอลเมื่อลูกว่าง */
  chaseWeight: number;
  /** ระยะสูงสุดจากตำแหน่งเดิมที่ยอมไล่ */
  chaseRadius: number;
  /** กดดันคู่แข่งเมื่อฝ่ายเราถือบอล (0 = ยืนลึก, 1 = บีบสูง) */
  pressAggression: number;
  /** โน้มส่งมากกว่ายิงเมื่อถือบอล */
  passBias: number;
  /** โน้มยิง */
  shootBias: number;
  /** 0 = กลางสนาม, 1 = วิ่งริมเส้น */
  dribbleWide: number;
  /** ดันเส้นสูงเมื่อทีมถือบอล (0–0.2) */
  pushUp: number;
  /** ตำแหน่ง Y offset จาก formation (-0.2 ถึง 0.2) */
  anchorYShift: number;
}

export const PLAYSTYLE_LABELS: Record<Playstyle, string> = {
  Speedster: 'Speedster',
  Playmaker: 'Playmaker',
  TargetMan: 'Target Man',
  Poacher: 'Poacher',
  BallWinner: 'Ball Winner',
  Anchor: 'Anchor',
  Fullback: 'Fullback',
  ShotStopper: 'Shot Stopper',
};

export const PLAYSTYLE_BEHAVIOR: Record<Playstyle, PlaystyleBehavior> = {
  Speedster: {
    chaseWeight: 0.55,
    chaseRadius: 200,
    pressAggression: 0.7,
    passBias: 0.35,
    shootBias: 1.2,
    dribbleWide: 0.85,
    pushUp: 0.14,
    anchorYShift: 0,
  },
  Playmaker: {
    chaseWeight: 0.25,
    chaseRadius: 120,
    pressAggression: 0.35,
    passBias: 1.4,
    shootBias: 0.5,
    dribbleWide: 0.2,
    pushUp: 0.06,
    anchorYShift: 0,
  },
  TargetMan: {
    chaseWeight: 0.15,
    chaseRadius: 80,
    pressAggression: 0.25,
    passBias: 0.9,
    shootBias: 1.0,
    dribbleWide: 0.15,
    pushUp: 0.16,
    anchorYShift: 0,
  },
  Poacher: {
    chaseWeight: 0.2,
    chaseRadius: 100,
    pressAggression: 0.3,
    passBias: 0.4,
    shootBias: 1.5,
    dribbleWide: 0.3,
    pushUp: 0.18,
    anchorYShift: 0.05,
  },
  BallWinner: {
    chaseWeight: 0.9,
    chaseRadius: 260,
    pressAggression: 0.85,
    passBias: 0.7,
    shootBias: 0.6,
    dribbleWide: 0.4,
    pushUp: 0.1,
    anchorYShift: 0,
  },
  Anchor: {
    chaseWeight: 0.35,
    chaseRadius: 140,
    pressAggression: 0.5,
    passBias: 0.6,
    shootBias: 0.3,
    dribbleWide: 0.1,
    pushUp: 0.02,
    anchorYShift: 0,
  },
  Fullback: {
    chaseWeight: 0.45,
    chaseRadius: 160,
    pressAggression: 0.55,
    passBias: 0.75,
    shootBias: 0.4,
    dribbleWide: 0.7,
    pushUp: 0.08,
    anchorYShift: 0.12,
  },
  ShotStopper: {
    chaseWeight: 0.05,
    chaseRadius: 40,
    pressAggression: 0.1,
    passBias: 0,
    shootBias: 0,
    dribbleWide: 0,
    pushUp: 0,
    anchorYShift: 0,
  },
};

const BY_POSITION: Record<Position, Playstyle[]> = {
  GK: ['ShotStopper'],
  DEF: ['Anchor', 'Fullback', 'BallWinner'],
  MID: ['Playmaker', 'BallWinner', 'Speedster', 'Playmaker'],
  FWD: ['Poacher', 'TargetMan', 'Speedster', 'TargetMan'],
};

export function rollPlaystyle(position: Position): Playstyle {
  return pickOne(BY_POSITION[position]);
}

export function ensurePlayerPlaystyle(player: Player): Playstyle {
  return player.playstyle ?? rollPlaystyle(player.position);
}

export function migratePlayer(player: Player): Player {
  if (player.playstyle) return player;
  return { ...player, playstyle: rollPlaystyle(player.position) };
}

export function getPlaystyleBehavior(style: Playstyle): PlaystyleBehavior {
  return PLAYSTYLE_BEHAVIOR[style];
}

export function playstyleShort(style: Playstyle): string {
  const map: Record<Playstyle, string> = {
    Speedster: 'SPD',
    Playmaker: 'PLM',
    TargetMan: 'TGT',
    Poacher: 'PCH',
    BallWinner: 'WIN',
    Anchor: 'ANC',
    Fullback: 'FB',
    ShotStopper: 'GK',
  };
  return map[style];
}
