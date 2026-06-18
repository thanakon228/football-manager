import type { MatchTeamInput, Playstyle, PlayerStats, Position } from '../../data/types.ts';
import { getPlaystyleBehavior, type PlaystyleBehavior } from '../../data/playstyles.ts';
import { chance, randFloat } from '../../utils/random.ts';

export const PITCH_W = 900;
export const PITCH_H = 520;
export const GOAL_HALF = 45;
const PENALTY_DEPTH = 140;
const PLAYABLE_INSET = 26;
const OUT_LINE_INSET = 18;
const THROW_STAND_Y = 22;

export interface FieldPlayer {
  id: string;
  name: string;
  teamIndex: 0 | 1;
  role: 'GK' | 'OUTFIELD';
  playstyle: Playstyle;
  stats: PlayerStats;
  x: number;
  y: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string | null;
  free: boolean;
}

export type MatchPhase = 'kickoff' | 'play' | 'goal' | 'setpiece' | 'finished';

type SetPieceType = 'throw_in' | 'goal_kick' | 'corner';

export interface MatchSnapshot {
  minute: number;
  homeScore: number;
  awayScore: number;
  phase: MatchPhase;
  players: FieldPlayer[];
  ball: BallState;
  message: string;
}

interface InternalPlayer extends FieldPlayer {
  homeGoalX: number;
  attackGoalX: number;
  slotIndex: number;
  position: Position;
}

interface SetPieceState {
  type: SetPieceType;
  team: 0 | 1;
  spotX: number;
  spotY: number;
  takerId: string;
  throwFromTop?: boolean;
}

interface BallFlight {
  isShot: boolean;
  shooterId: string | null;
  passerId: string | null;
  passTargetId: string | null;
}

const FORMATION_5 = [
  { x: 0.08, y: 0.5 },
  { x: 0.25, y: 0.22 },
  { x: 0.25, y: 0.78 },
  { x: 0.42, y: 0.38 },
  { x: 0.42, y: 0.62 },
];

export class MatchEngine {
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;

  private players: InternalPlayer[] = [];
  private ball: BallState = { x: PITCH_W / 2, y: PITCH_H / 2, vx: 0, vy: 0, ownerId: null, free: true };
  private flight: BallFlight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
  private minute = 0;
  private homeScore = 0;
  private awayScore = 0;
  private phase: MatchPhase = 'kickoff';
  private message = 'Kick off!';
  private messageHold = 0;
  private phaseTimer = 0;
  private speed = 1;
  private chaserIds = new Set<string>();
  private passBlockId: string | null = null;
  private passBlockTimer = 0;
  private lastTouchTeam: 0 | 1 | null = null;
  private setPiece: SetPieceState | null = null;
  private setPieceExecuted = false;
  private throwCooldown = 0;

  constructor(home: MatchTeamInput, away: MatchTeamInput) {
    this.homeTeamId = home.id;
    this.awayTeamId = away.id;
    this.homeTeamName = home.name;
    this.awayTeamName = away.name;
    this.players = [...this.spawnTeam(home, 0), ...this.spawnTeam(away, 1)];
    this.resetKickoff(0);
  }

  setSpeed(multiplier: 1 | 2 | 4): void {
    this.speed = multiplier;
  }

  update(deltaMs: number): void {
    const dt = (deltaMs / 1000) * this.speed;
    this.phaseTimer += dt;
    if (this.messageHold > 0) this.messageHold -= dt;
    if (this.passBlockTimer > 0) this.passBlockTimer -= dt;
    if (this.throwCooldown > 0) this.throwCooldown -= dt;

    if (this.phase === 'finished') return;

    if (this.phase === 'goal') {
      if (this.phaseTimer >= 2) {
        const homeScored = this.message.includes(this.homeTeamName);
        this.resetKickoff(homeScored ? 1 : 0);
      }
      return;
    }

    if (this.phase === 'setpiece') {
      this.updateSetPiece(dt);
      return;
    }

    this.minute = Math.min(90, this.minute + dt * 4.5);
    if (this.minute >= 90) {
      this.phase = 'finished';
      this.setMessage('Full time whistle!', 3, true);
      this.ball.ownerId = null;
      this.ball.free = true;
      return;
    }

    this.chaserIds = this.ball.free ? this.pickChasers() : new Set();
    this.updatePlayers(dt);

    const carrier = this.players.find((p) => p.id === this.ball.ownerId);
    if (carrier && !this.ball.free) {
      this.ball.x = carrier.x + (carrier.attackGoalX === 0 ? 8 : -8);
      this.ball.y = carrier.y;
    }

    this.checkTouchline();
    if (this.phase !== 'play') {
      this.clampPlayerPositions();
      return;
    }

    this.updateBall(dt);
    this.checkGoalLine();
    if (this.phase !== 'play') {
      this.clampPlayerPositions();
      return;
    }

    this.checkTouchline();
    this.clampPlayerPositions();
  }

  getSnapshot(): MatchSnapshot {
    return {
      minute: Math.floor(this.minute),
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      phase: this.phase,
      players: this.players.map(({ id, name, teamIndex, role, playstyle, stats, x, y }) => ({
        id,
        name,
        teamIndex,
        role,
        playstyle,
        stats,
        x,
        y,
      })),
      ball: { ...this.ball },
      message: this.message,
    };
  }

  private spawnTeam(team: MatchTeamInput, teamIndex: 0 | 1): InternalPlayer[] {
    const ordered = orderLineup(team.players);
    const flip = teamIndex === 1;

    return ordered.map((p, i) => {
      const slot = FORMATION_5[i] ?? FORMATION_5[FORMATION_5.length - 1]!;
      const xRatio = flip ? 1 - slot.x : slot.x;
      const role = p.position === 'GK' ? 'GK' : 'OUTFIELD';
      return {
        id: p.id,
        name: p.name,
        teamIndex,
        role,
        playstyle: p.playstyle,
        position: p.position,
        slotIndex: i,
        stats: p.stats,
        x: xRatio * PITCH_W,
        y: slot.y * PITCH_H,
        homeGoalX: flip ? PITCH_W : 0,
        attackGoalX: flip ? 0 : PITCH_W,
      };
    });
  }

  private resetKickoff(kickoffTeam: 0 | 1): void {
    this.phase = 'play';
    this.phaseTimer = 0;
    this.flight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
    this.passBlockId = null;
    this.passBlockTimer = 0;
    this.lastTouchTeam = kickoffTeam;
    this.setPiece = null;
    this.setPieceExecuted = false;
    this.ball = { x: PITCH_W / 2, y: PITCH_H / 2, vx: 0, vy: 0, ownerId: null, free: true };

    for (const p of this.players) {
      const anchor = this.getAnchor(p, false);
      p.x = anchor.x;
      p.y = anchor.y;
    }

    const teamName = kickoffTeam === 0 ? this.homeTeamName : this.awayTeamName;
    const kickoffPlayer =
      this.players.find((p) => p.teamIndex === kickoffTeam && p.playstyle === 'Playmaker') ??
      this.players.find((p) => p.teamIndex === kickoffTeam && p.role === 'OUTFIELD');
    if (kickoffPlayer) {
      this.giveBall(kickoffPlayer);
      this.setMessage(`Kick off — ${teamName} (${kickoffPlayer.name})`, 1.5, true);
    } else {
      this.setMessage(`Kick off — ${teamName}`, 1.5, true);
    }
  }

  private updatePlayers(dt: number): void {
    const carrier = this.players.find((p) => p.id === this.ball.ownerId);

    for (const p of this.players) {
      const behavior = getPlaystyleBehavior(p.playstyle);
      const speed = (38 + p.stats.pace * 0.55) * dt * this.speedMultiplier(p, carrier);

      if (carrier && p.id === carrier.id) {
        this.updateCarrier(p, behavior, speed, dt);
        continue;
      }

      if (p.role === 'GK') {
        this.updateGoalkeeper(p, speed, carrier);
        continue;
      }

      if (this.ball.free) {
        if (this.chaserIds.has(p.id)) {
          this.moveToward(p, this.ball.x, this.ball.y, speed * 1.08);
          if (this.dist(p, this.ball) < 14 && this.canReceivePass(p)) this.giveBall(p);
        } else {
          const anchor = this.getAnchor(p, false);
          this.moveToward(p, anchor.x, anchor.y, speed * 0.75);
        }
        continue;
      }

      if (carrier && carrier.teamIndex !== p.teamIndex) {
        this.updateDefender(p, carrier, behavior, speed);
        continue;
      }

      const teamHasBall = carrier && carrier.teamIndex === p.teamIndex;
      const anchor = this.getAnchor(p, !!teamHasBall);
      this.moveToward(p, anchor.x, anchor.y, speed * 0.8);
    }
  }

  private clampPlayerPositions(): void {
    for (const p of this.players) {
      p.x = Math.max(PLAYABLE_INSET, Math.min(PITCH_W - PLAYABLE_INSET, p.x));
      p.y = Math.max(PLAYABLE_INSET, Math.min(PITCH_H - PLAYABLE_INSET, p.y));
    }
  }

  private updateCarrier(p: InternalPlayer, behavior: PlaystyleBehavior, speed: number, dt: number): void {
    const distToGoal = Math.abs(p.x - p.attackGoalX);
    const dribbleTarget = this.getAttackDribbleTarget(p, behavior);
    const dribbleSpeed = speed * this.dribbleSpeedMultiplier(p);

    this.moveToward(p, dribbleTarget.x, dribbleTarget.y, dribbleSpeed);

    const shootRoll = this.calcShootChance(p, behavior, dt, distToGoal);
    const passRoll = this.calcPassChance(p, behavior, dt, distToGoal);

    if (shootRoll > 0 && chance(shootRoll)) {
      this.shoot(p);
    } else if (passRoll > 0 && chance(passRoll)) {
      this.tryPass(p, behavior);
    }
  }

  private getAttackDribbleTarget(
    p: InternalPlayer,
    behavior: PlaystyleBehavior,
  ): { x: number; y: number } {
    let depthFromGoal = 110;

    if (p.playstyle === 'Poacher' || p.playstyle === 'Speedster') {
      depthFromGoal = 60;
    } else if (p.position === 'FWD') {
      depthFromGoal = 75;
    } else if (p.playstyle === 'TargetMan') {
      depthFromGoal = 95;
    } else if (p.playstyle === 'Playmaker' || p.position === 'MID') {
      depthFromGoal = 155;
    } else if (p.playstyle === 'BallWinner') {
      depthFromGoal = 190;
    } else if (p.position === 'DEF' || p.playstyle === 'Anchor' || p.playstyle === 'Fullback') {
      depthFromGoal = 260;
    }

    const targetX = p.attackGoalX === 0 ? depthFromGoal : PITCH_W - depthFromGoal;
    const wideSign = p.slotIndex % 2 === 0 ? -1 : 1;
    const wideOffset = behavior.dribbleWide * 130 * wideSign;
    let targetY = PITCH_H / 2 + wideOffset;

    if (p.playstyle === 'Poacher') {
      targetY = PITCH_H / 2 + randFloat(-45, 45);
    } else if (p.playstyle === 'Playmaker') {
      targetY = PITCH_H / 2 + randFloat(-35, 35);
    } else if (behavior.dribbleWide < 0.35) {
      targetY = PITCH_H / 2 + randFloat(-30, 30);
    }

    return { x: targetX, y: targetY };
  }

  private dribbleSpeedMultiplier(p: InternalPlayer): number {
    if (p.playstyle === 'Speedster') return 1.22;
    if (p.position === 'FWD') return 1.12;
    if (p.playstyle === 'Poacher') return 1.1;
    if (p.position === 'DEF' || p.playstyle === 'Anchor') return 0.88;
    return 1;
  }

  private calcShootChance(
    p: InternalPlayer,
    behavior: PlaystyleBehavior,
    dt: number,
    distToGoal: number,
  ): number {
    if (distToGoal > 300) return 0;
    if (p.playstyle === 'Playmaker' && distToGoal > 170) return 0;
    if (p.playstyle === 'Anchor' || p.playstyle === 'Fullback') return 0;

    let chancePct = p.stats.shoot * behavior.shootBias * dt * 60;

    if (distToGoal < 110) chancePct *= 0.14;
    else if (distToGoal < 180) chancePct *= 0.08;
    else chancePct *= 0.035;

    if (p.playstyle === 'Poacher') chancePct *= 1.6;
    if (p.playstyle === 'Speedster') chancePct *= 1.25;
    if (p.position === 'FWD') chancePct *= 1.3;

    return chancePct;
  }

  private calcPassChance(
    p: InternalPlayer,
    behavior: PlaystyleBehavior,
    dt: number,
    distToGoal: number,
  ): number {
    let chancePct = 2.2 * behavior.passBias * dt * 60;

    if (distToGoal < 140) chancePct *= 0.2;
    else if (distToGoal < 220) chancePct *= 0.45;

    if (p.playstyle === 'Poacher' || p.playstyle === 'Speedster') chancePct *= 0.35;
    if (p.position === 'FWD' && distToGoal < 200) chancePct *= 0.25;
    if (p.position === 'DEF' || p.playstyle === 'Anchor') chancePct *= 1.4;

    return chancePct;
  }

  private updateGoalkeeper(
    p: InternalPlayer,
    speed: number,
    carrier: InternalPlayer | undefined,
  ): void {
    const gx = p.homeGoalX === 0 ? 38 : PITCH_W - 38;
    let targetY = PITCH_H / 2;

    const shotThreat = this.ball.free && this.flight.isShot && this.isBallThreateningGoal(p.teamIndex);
    if (shotThreat) {
      const diveY = Math.max(GOAL_HALF + 20, Math.min(PITCH_H - GOAL_HALF - 20, this.ball.y));
      this.moveToward(p, gx, diveY, speed * 1.35);
      return;
    }

    if (this.ball.free && this.chaserIds.has(p.id) && this.isBallInGkArea(p)) {
      this.moveToward(p, this.ball.x, this.ball.y, speed * 0.85);
      return;
    }

    if (carrier && carrier.teamIndex !== p.teamIndex && this.dist(p, this.ball) < 220) {
      targetY = this.ball.y;
    }

    this.moveToward(p, gx, targetY, speed * 0.7);
  }

  private updateDefender(
    p: InternalPlayer,
    carrier: InternalPlayer,
    behavior: PlaystyleBehavior,
    speed: number,
  ): void {
    const ownHalf =
      p.teamIndex === 0 ? carrier.x < PITCH_W * 0.55 : carrier.x > PITCH_W * 0.45;
    const press = behavior.pressAggression > 0.45 && (ownHalf || behavior.chaseWeight > 0.6);

    if (press && this.dist(p, carrier) < 180 + behavior.pressAggression * 80) {
      this.moveToward(p, carrier.x, carrier.y, speed * (0.85 + behavior.pressAggression * 0.25));
      if (this.dist(p, carrier) < 16 && chance(p.stats.tackle * behavior.pressAggression * 0.8)) {
        this.giveBall(p);
        this.setMessage(`${p.name} wins the ball!`, 1.6);
      }
      return;
    }

    const anchor = this.getAnchor(p, false);
    const blockX = (anchor.x + carrier.x) / 2;
    const blockY = (anchor.y + carrier.y) / 2;
    this.moveToward(p, blockX, blockY, speed * 0.7);
  }

  private pickChasers(): Set<string> {
    const ids = new Set<string>();
    for (const teamIndex of [0, 1] as const) {
      const candidates = this.players
        .filter((p) => p.teamIndex === teamIndex && p.role === 'OUTFIELD')
        .map((p) => ({ p, score: this.chaseScore(p) }))
        .filter((x) => x.score > 0.15)
        .sort((a, b) => b.score - a.score);

      for (const c of candidates.slice(0, 2)) {
        ids.add(c.p.id);
      }
    }
    return ids;
  }

  private chaseScore(p: InternalPlayer): number {
    const behavior = getPlaystyleBehavior(p.playstyle);
    const distBall = this.dist(p, this.ball);
    if (distBall > behavior.chaseRadius) return 0;

    const anchor = this.getAnchor(p, false);
    const distAnchor = this.dist(p, anchor);
    const ballInOwnHalf =
      p.teamIndex === 0 ? this.ball.x < PITCH_W * 0.5 : this.ball.x > PITCH_W * 0.5;

    let score = behavior.chaseWeight * (1 - distBall / behavior.chaseRadius);
    if (p.playstyle === 'Poacher' || p.playstyle === 'TargetMan') {
      score *= ballInOwnHalf ? 0.35 : 0.7;
    }
    if (p.playstyle === 'Anchor' || p.playstyle === 'Fullback') {
      score *= ballInOwnHalf ? 1.3 : 0.45;
    }
    score *= 1 - Math.min(0.5, distAnchor / 400);
    return score;
  }

  private getAnchor(p: InternalPlayer, teamHasBall: boolean): { x: number; y: number } {
    const slot = FORMATION_5[p.slotIndex] ?? FORMATION_5[1]!;
    const behavior = getPlaystyleBehavior(p.playstyle);
    const flip = p.teamIndex === 1;
    const carrier = teamHasBall
      ? this.players.find((c) => c.id === this.ball.ownerId)
      : undefined;
    const carrierNearGoal =
      carrier && Math.abs(carrier.x - carrier.attackGoalX) < 250;
    const push = teamHasBall ? behavior.pushUp + (carrierNearGoal ? 0.14 : 0) : 0;
    let xRatio = flip ? 1 - (slot.x + push) : slot.x + push;

    if (p.playstyle === 'Poacher' && teamHasBall) xRatio = flip ? 1 - 0.82 : 0.82;
    if (p.position === 'FWD' && teamHasBall && carrier && carrier.id !== p.id && carrierNearGoal) {
      xRatio = flip ? 1 - 0.8 : 0.8;
    }
    if (p.playstyle === 'Fullback') xRatio = flip ? 1 - (slot.x + 0.02) : slot.x + 0.02;

    let yRatio = slot.y + behavior.anchorYShift;
    if (p.playstyle === 'Speedster') yRatio += (p.slotIndex % 2 === 0 ? -1 : 1) * 0.08;
    if (p.playstyle === 'Fullback') yRatio = slot.y > 0.5 ? 0.82 : 0.18;

    yRatio = Math.max(0.12, Math.min(0.88, yRatio));
    return { x: xRatio * PITCH_W, y: yRatio * PITCH_H };
  }

  private speedMultiplier(p: InternalPlayer, carrier: InternalPlayer | undefined): number {
    if (p.playstyle === 'Speedster') return 1.15;
    if (p.playstyle === 'Anchor') return 0.9;
    if (carrier && p.id === carrier.id && p.playstyle === 'Playmaker') return 0.95;
    return 1;
  }

  private updateBall(dt: number): void {
    if (!this.ball.free) return;

    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
    this.ball.vx *= 0.985;
    this.ball.vy *= 0.985;

    if (this.flight.isShot && this.tryGoalkeeperSave()) {
      return;
    }

    const gk = this.players.find(
      (p) => p.role === 'GK' && this.isBallInGkArea(p) && this.dist(p, this.ball) < 22,
    );
    if (gk) {
      this.giveBall(gk);
      this.setMessage(`${gk.name} collects the ball`, 1.4);
      return;
    }

    if (this.flight.passTargetId && this.flight.passerId) {
      const target = this.getPlayer(this.flight.passTargetId);
      if (target && this.canReceivePass(target) && this.dist(target, this.ball) < 20) {
        this.giveBall(target);
        return;
      }
    }

    const nearest = this.players
      .filter((p) => p.role === 'OUTFIELD' && this.canReceivePass(p))
      .map((p) => ({ p, d: this.dist(p, this.ball) }))
      .sort((a, b) => a.d - b.d)[0];

    if (nearest && nearest.d < 14) {
      this.giveBall(nearest.p);
    }
  }

  private tryGoalkeeperSave(): boolean {
    const speed = Math.hypot(this.ball.vx, this.ball.vy);
    if (speed < 40) return false;

    const threatLeft = this.ball.vx < -25 && this.ball.x < PENALTY_DEPTH;
    const threatRight = this.ball.vx > 25 && this.ball.x > PITCH_W - PENALTY_DEPTH;
    if (!threatLeft && !threatRight) return false;

    const defendingTeam: 0 | 1 = threatRight ? 1 : 0;
    const gk = this.players.find((p) => p.teamIndex === defendingTeam && p.role === 'GK');
    if (!gk) return false;

    const goalLineX = defendingTeam === 0 ? 0 : PITCH_W;
    const distToLine = Math.abs(this.ball.x - goalLineX);
    if (distToLine > 55) return false;

    const inMouth = this.isInGoalMouth(this.ball.y);
    const gkAligned = Math.abs(gk.y - this.ball.y) < GOAL_HALF + 35;
    const gkReady = this.dist(gk, this.ball) < 70 || gkAligned;

    if (!inMouth || !gkReady) return false;

    const reflex = gk.stats.tackle * 0.45 + gk.stats.pace * 0.25 + gk.stats.shoot * 0.1;
    const styleBonus = gk.playstyle === 'ShotStopper' ? 18 : 8;
    const shotPower = Math.min(99, speed * 0.35);
    const saveRoll = (reflex + styleBonus) / (reflex + styleBonus + shotPower);

    const shooter = this.flight.shooterId ? this.getPlayer(this.flight.shooterId) : undefined;

    if (chance(saveRoll)) {
      const awayFromGoal = defendingTeam === 0 ? 1 : -1;
      this.ball.vx = Math.abs(this.ball.vx) * 0.45 * awayFromGoal + randFloat(-30, 30);
      this.ball.vy = (gk.y - this.ball.y) * 0.6 + randFloat(-80, 80);
      this.flight.isShot = false;
      this.flight.shooterId = null;
      this.recordTouch(gk);

      const saveMsg =
        saveRoll < 0.42
          ? `🧤 Brilliant save by ${gk.name}!`
          : `🧤 ${gk.name} saves${shooter ? ` — shot from ${shooter.name}` : ''}!`;
      this.setMessage(saveMsg, 2);
      return true;
    }

    return false;
  }

  private checkTouchline(): void {
    if (this.phase !== 'play') return;
    if (this.throwCooldown > 0) return;
    if (this.ball.x < 0 || this.ball.x > PITCH_W) return;

    const carrier = this.ball.ownerId ? this.getPlayer(this.ball.ownerId) : undefined;
    const checkY = carrier && !this.ball.free ? carrier.y : this.ball.y;
    const checkX = carrier && !this.ball.free ? carrier.x : this.ball.x;

    const outTop = this.ball.free ? checkY < 2 : checkY < OUT_LINE_INSET;
    const outBottom = this.ball.free ? checkY > PITCH_H - 2 : checkY > PITCH_H - OUT_LINE_INSET;
    if (!outTop && !outBottom) return;

    const outX = Math.max(50, Math.min(PITCH_W - 50, checkX));
    const takingTeam = this.opponentOf(this.lastTouchTeam);

    if (carrier && !this.ball.free) {
      this.ball.ownerId = null;
      this.ball.free = false;
      this.ball.vx = 0;
      this.ball.vy = 0;
    }

    this.startThrowIn(takingTeam, outX, outTop);
  }

  private startThrowIn(team: 0 | 1, spotX: number, fromTop: boolean): void {
    const spotY = fromTop ? 0 : PITCH_H;
    const taker = this.pickThrowInTaker(team, spotX, spotY);
    if (!taker) return;

    this.phase = 'setpiece';
    this.phaseTimer = 0;
    this.setPieceExecuted = false;
    this.setPiece = { type: 'throw_in', team, spotX, spotY, takerId: taker.id, throwFromTop: fromTop };
    this.flight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
    this.passBlockId = null;
    this.passBlockTimer = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.ownerId = null;
    this.ball.free = false;

    const standY = fromTop ? THROW_STAND_Y : PITCH_H - THROW_STAND_Y;
    taker.x = spotX;
    taker.y = standY;
    this.ball.x = spotX;
    this.ball.y = standY;

    const teamName = team === 0 ? this.homeTeamName : this.awayTeamName;
    this.setMessage(`↔️ Throw-in — ${teamName} (${taker.name})`, 2, true);
  }

  private pickThrowInTaker(team: 0 | 1, spotX: number, spotY: number): InternalPlayer | undefined {
    const outfield = this.players.filter((p) => p.teamIndex === team && p.role === 'OUTFIELD');
    if (!outfield.length) return undefined;

    return outfield.sort(
      (a, b) => this.dist(a, { x: spotX, y: spotY }) - this.dist(b, { x: spotX, y: spotY }),
    )[0];
  }

  private checkGoalLine(): void {
    if (!this.ball.free) return;

    const crossedLeft = this.ball.x <= 0;
    const crossedRight = this.ball.x >= PITCH_W;
    if (!crossedLeft && !crossedRight) return;

    const inMouth = this.isInGoalMouth(this.ball.y);
    const shooter = this.flight.shooterId ? this.getPlayer(this.flight.shooterId) : undefined;

    if (inMouth) {
      if (crossedLeft) {
        this.awayScore++;
        this.phase = 'goal';
        this.phaseTimer = 0;
        this.setMessage(
          `⚽ GOAL! ${this.awayTeamName}${shooter ? ` — ${shooter.name} scores!` : ''}`,
          3,
          true,
        );
      } else {
        this.homeScore++;
        this.phase = 'goal';
        this.phaseTimer = 0;
        this.setMessage(
          `⚽ GOAL! ${this.homeTeamName}${shooter ? ` — ${shooter.name} scores!` : ''}`,
          3,
          true,
        );
      }
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.flight.isShot = false;
      return;
    }

    if (this.flight.isShot && shooter) {
      const wideMsg =
        Math.abs(this.ball.y - PITCH_H / 2) > GOAL_HALF + 20
          ? `${shooter.name} shoots wide!`
          : `${shooter.name}'s shot goes over!`;
      this.setMessage(wideMsg, 1.8);
    }

    const defendingTeam: 0 | 1 = crossedLeft ? 0 : 1;
    const attackingTeam: 0 | 1 = crossedLeft ? 1 : 0;
    const lastTouchWasAttack = this.lastTouchTeam === attackingTeam;

    if (lastTouchWasAttack) {
      const spotX = defendingTeam === 0 ? 55 : PITCH_W - 55;
      this.startSetPiece('goal_kick', defendingTeam, spotX, PITCH_H / 2);
    } else {
      const spotX = crossedLeft ? 12 : PITCH_W - 12;
      const spotY = this.ball.y < PITCH_H / 2 ? 12 : PITCH_H - 12;
      this.startSetPiece('corner', attackingTeam, spotX, spotY);
    }
  }

  private updateSetPiece(dt: number): void {
    if (!this.setPiece) {
      this.phase = 'play';
      return;
    }

    const taker = this.getPlayer(this.setPiece.takerId);
    if (taker) {
      if (this.setPiece.type === 'throw_in') {
        const standY = this.setPiece.throwFromTop ? THROW_STAND_Y : PITCH_H - THROW_STAND_Y;
        taker.x = this.setPiece.spotX;
        taker.y = standY;
        this.ball.x = this.setPiece.spotX;
        this.ball.y = standY;
      } else {
        taker.x = this.setPiece.spotX;
        taker.y = this.clampYInside(this.setPiece.spotY);
        this.ball.x = this.setPiece.spotX;
        this.ball.y = this.clampYInside(this.setPiece.spotY);
      }
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.ownerId = null;
      this.ball.free = false;
    }

    for (const p of this.players) {
      if (p.id === this.setPiece.takerId) continue;
      if (this.setPiece.type === 'throw_in') {
        const inwardY = this.setPiece.throwFromTop ? PLAYABLE_INSET + 60 : PITCH_H - PLAYABLE_INSET - 60;
        const targetX =
          this.setPiece.spotX +
          (p.teamIndex === this.setPiece.team ? randFloat(-50, 50) : randFloat(-90, 90));
        this.moveToward(
          p,
          Math.max(PLAYABLE_INSET + 20, Math.min(PITCH_W - PLAYABLE_INSET - 20, targetX)),
          inwardY + (p.id.charCodeAt(0) % 5) * 12,
          90 * dt,
        );
      } else {
        const anchor = this.getAnchor(p, false);
        this.moveToward(p, anchor.x, anchor.y, 60 * dt);
      }
    }

    if (!this.setPieceExecuted && this.phaseTimer >= 1) {
      this.executeSetPiece();
      this.setPieceExecuted = true;
    }

    if (this.phaseTimer >= 1.6) {
      if (this.setPiece?.type === 'throw_in') {
        const taker = this.getPlayer(this.setPiece.takerId);
        if (taker) {
          taker.y = this.setPiece.throwFromTop
            ? PLAYABLE_INSET + 35
            : PITCH_H - PLAYABLE_INSET - 35;
        }
        this.throwCooldown = 1.2;
      }
      this.phase = 'play';
      this.setPiece = null;
      this.setPieceExecuted = false;
      this.phaseTimer = 0;
    }
  }

  private startSetPiece(type: SetPieceType, team: 0 | 1, spotX: number, spotY: number): void {
    const taker = this.pickSetPieceTaker(type, team, spotX, spotY);
    if (!taker) return;

    this.phase = 'setpiece';
    this.phaseTimer = 0;
    this.setPieceExecuted = false;
    this.setPiece = { type, team, spotX, spotY, takerId: taker.id };
    this.flight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
    this.passBlockId = null;
    this.passBlockTimer = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.ownerId = null;
    this.ball.free = false;

    const teamName = team === 0 ? this.homeTeamName : this.awayTeamName;
    const msg =
      type === 'throw_in'
        ? `↔️ Throw-in — ${teamName} (${taker.name})`
        : type === 'goal_kick'
          ? `🥅 Goal kick — ${teamName} (${taker.name})`
          : `🚩 Corner kick — ${teamName} (${taker.name})`;
    this.setMessage(msg, 2, true);
  }

  private pickSetPieceTaker(
    type: SetPieceType,
    team: 0 | 1,
    spotX: number,
    spotY: number,
  ): InternalPlayer | undefined {
    const squad = this.players.filter((p) => p.teamIndex === team);

    if (type === 'goal_kick') {
      return squad.find((p) => p.role === 'GK');
    }

    const outfield = squad.filter((p) => p.role === 'OUTFIELD');

    if (type === 'corner') {
      return (
        outfield.find((p) => p.playstyle === 'Playmaker') ??
        outfield.sort((a, b) => b.stats.pass - a.stats.pass)[0]
      );
    }

    return outfield.sort(
      (a, b) => this.dist(a, { x: spotX, y: spotY }) - this.dist(b, { x: spotX, y: spotY }),
    )[0];
  }

  private executeSetPiece(): void {
    const sp = this.setPiece;
    if (!sp) return;

    const taker = this.getPlayer(sp.takerId);
    if (!taker) return;

    if (sp.type === 'throw_in') this.executeThrowIn(taker);
    else if (sp.type === 'goal_kick') this.executeGoalKick(taker);
    else if (sp.type === 'corner') this.executeCorner(taker);
  }

  private executeThrowIn(taker: InternalPlayer): void {
    const sp = this.setPiece;
    if (!sp) return;

    const fromTop = sp.throwFromTop ?? sp.spotY < PITCH_H / 2;
    const standY = fromTop ? THROW_STAND_Y : PITCH_H - THROW_STAND_Y;
    taker.x = sp.spotX;
    taker.y = standY;

    const mates = this.players.filter(
      (p) => p.teamIndex === taker.teamIndex && p.id !== taker.id && p.role === 'OUTFIELD',
    );
    if (!mates.length) return;

    const target = mates.sort(
      (a, b) => this.throwTargetScore(taker, a, fromTop) - this.throwTargetScore(taker, b, fromTop),
    ).pop()!;

    const minReceiveY = fromTop ? PLAYABLE_INSET + 55 : PITCH_H - PLAYABLE_INSET - 55;
    const targetX = target.x + randFloat(-20, 20);
    const targetY = fromTop
      ? Math.max(target.y, minReceiveY)
      : Math.min(target.y, minReceiveY);

    const dx = targetX - taker.x;
    let dy = targetY - taker.y;
    if (fromTop && dy < 40) dy = 60;
    if (!fromTop && dy > -40) dy = -60;

    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const power = 130 + taker.stats.pass * 0.9;

    this.ball.x = taker.x + nx * 8;
    this.ball.y = standY + (fromTop ? 8 : -8);
    this.ball.vx = nx * power * 0.55;
    this.ball.vy = ny * power;
    this.ball.free = true;
    this.flight = { isShot: false, shooterId: null, passerId: taker.id, passTargetId: target.id };
    this.passBlockId = taker.id;
    this.passBlockTimer = 0.6;
    this.throwCooldown = 1.2;
    this.recordTouch(taker);
    this.setMessage(`↔️ ${taker.name} throws to ${target.name}`, 1.8, true);

    taker.y = fromTop ? PLAYABLE_INSET + 30 : PITCH_H - PLAYABLE_INSET - 30;
  }

  private throwTargetScore(taker: InternalPlayer, target: InternalPlayer, fromTop: boolean): number {
    let score = 0;
    score += fromTop ? target.y : PITCH_H - target.y;
    score += Math.min(target.stats.pace, 80) * 0.4;
    if (target.position === 'FWD' || target.playstyle === 'TargetMan') score += 25;
    const dist = this.dist(taker, target);
    if (dist > 60 && dist < 200) score += 30;
    if (dist > 280) score -= 40;
    if (fromTop && target.y < PLAYABLE_INSET + 40) score -= 80;
    if (!fromTop && target.y > PITCH_H - PLAYABLE_INSET - 40) score -= 80;
    return score;
  }

  private executeGoalKick(taker: InternalPlayer): void {
    const kickDir = taker.homeGoalX === 0 ? 1 : -1;
    const mates = this.players.filter(
      (p) => p.teamIndex === taker.teamIndex && p.role === 'OUTFIELD',
    );
    const target = mates.sort((a, b) => (kickDir > 0 ? b.x - a.x : a.x - b.x))[0];
    if (!target) return;

    this.ball.x = taker.homeGoalX === 0 ? 75 : PITCH_W - 75;
    this.ball.y = PITCH_H / 2 + randFloat(-50, 50);
    this.ball.free = true;

    if (target) {
      const dx = target.x - this.ball.x;
      const dy = target.y - this.ball.y;
      const len = Math.hypot(dx, dy) || 1;
      const power = 175 + taker.stats.pass * 1.1;
      this.ball.vx = (dx / len) * power;
      this.ball.vy = (dy / len) * power;
      this.flight = { isShot: false, shooterId: null, passerId: taker.id, passTargetId: target.id };
      this.setMessage(`🥅 ${taker.name} goal kick to ${target.name}`, 1.6, true);
    } else {
      this.ball.vx = kickDir * 200;
      this.ball.vy = randFloat(-30, 30);
      this.flight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
      this.setMessage(`🥅 ${taker.name} takes the goal kick`, 1.6, true);
    }
    this.recordTouch(taker);
  }

  private executeCorner(taker: InternalPlayer): void {
    const goalX = taker.attackGoalX;
    const targetX = goalX === 0 ? PITCH_W * 0.9 : PITCH_W * 0.1;
    const targetY = PITCH_H / 2 + randFloat(-55, 55);
    const dx = targetX - taker.x;
    const dy = targetY - taker.y;
    const len = Math.hypot(dx, dy) || 1;
    const power = 150 + taker.stats.pass * 1.05;

    this.ball.x = taker.x + (dx / len) * 6;
    this.ball.y = taker.y + (dy / len) * 6;
    this.ball.vx = (dx / len) * power;
    this.ball.vy = (dy / len) * power;
    this.ball.free = true;
    this.flight = { isShot: false, shooterId: null, passerId: taker.id, passTargetId: null };
    this.recordTouch(taker);
    this.setMessage(`🚩 ${taker.name} crosses from the corner!`, 1.8, true);
  }

  private opponentOf(team: 0 | 1 | null): 0 | 1 {
    if (team === 0) return 1;
    if (team === 1) return 0;
    return this.ball.x < PITCH_W / 2 ? 0 : 1;
  }

  private clampYInside(y: number): number {
    if (y <= 0) return 14;
    if (y >= PITCH_H) return PITCH_H - 14;
    return Math.max(14, Math.min(PITCH_H - 14, y));
  }

  private recordTouch(p: InternalPlayer): void {
    this.lastTouchTeam = p.teamIndex;
  }

  private shoot(p: InternalPlayer): void {
    const behavior = getPlaystyleBehavior(p.playstyle);
    const targetY = PITCH_H / 2 + randFloat(-GOAL_HALF * 0.75, GOAL_HALF * 0.75);
    const power = (200 + p.stats.shoot * 1.4) * (p.playstyle === 'Poacher' ? 1.12 : 1);
    const dir = p.attackGoalX === 0 ? -1 : 1;
    const dx = dir * power;
    const dy = (targetY - p.y) * (1.2 + behavior.shootBias * 0.4);

    this.recordTouch(p);
    this.releaseBall();
    this.ball.x = p.x + dir * 18;
    this.ball.y = p.y;
    this.ball.vx = dx;
    this.ball.vy = dy;
    this.flight = { isShot: true, shooterId: p.id, passerId: null, passTargetId: null };

    const dist = Math.abs(p.x - p.attackGoalX);
    const msg =
      dist < 90
        ? `🔥 ${p.name} shoots from close range!`
        : p.playstyle === 'Poacher'
          ? `🎯 ${p.name} (Poacher) takes a shot!`
          : `⚡ ${p.name} shoots!`;
    this.setMessage(msg, 1.8);
  }

  private tryPass(p: InternalPlayer, behavior: PlaystyleBehavior): void {
    const distToGoal = Math.abs(p.x - p.attackGoalX);
    let mates = this.players.filter(
      (m) => m.teamIndex === p.teamIndex && m.id !== p.id && m.role === 'OUTFIELD',
    );
    if (!mates.length) return;

    if ((p.position === 'FWD' || p.playstyle === 'Poacher' || p.playstyle === 'Speedster') && distToGoal < 230) {
      const forwardMates = mates.filter(
        (m) => Math.abs(m.x - m.attackGoalX) <= distToGoal + 50,
      );
      if (forwardMates.length > 0) mates = forwardMates;
      else if (distToGoal < 160) return;
    }

    const target = mates.sort(
      (a, b) => this.passTargetScore(p, a, behavior) - this.passTargetScore(p, b, behavior),
    ).pop()!;
    const power = 140 + p.stats.pass * (p.playstyle === 'Playmaker' ? 1.25 : 1);
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;

    this.recordTouch(p);
    this.releaseBall();
    this.ball.x = p.x + nx * 28;
    this.ball.y = p.y + ny * 28;
    this.ball.vx = nx * power;
    this.ball.vy = ny * power;
    this.flight = { isShot: false, shooterId: null, passerId: p.id, passTargetId: target.id };
    this.passBlockId = p.id;
    this.passBlockTimer = 0.4;

    const forward =
      Math.abs(target.x - target.attackGoalX) < Math.abs(p.x - p.attackGoalX) - 30;
    const msg = p.playstyle === 'Playmaker' && forward
      ? `✨ ${p.name} plays a through ball to ${target.name}!`
      : `👟 ${p.name} passes to ${target.name}`;
    this.setMessage(msg, 1.5);
  }

  private passTargetScore(
    passer: InternalPlayer,
    target: InternalPlayer,
    behavior: PlaystyleBehavior,
  ): number {
    const forward = Math.abs(target.x - target.attackGoalX) < Math.abs(passer.x - passer.attackGoalX) - 20;
    let score = target.stats.pace * 0.3 + (forward ? 55 : 0);

    if (target.position === 'FWD' && forward) score += 40;
    if (target.playstyle === 'Speedster' && forward) score += 35;
    if (target.playstyle === 'TargetMan') score += 30;
    if (target.playstyle === 'Poacher' && forward) score += 55;
    if (target.playstyle === 'Anchor' && !forward) score += 20;
    if (!forward) score -= 25;
    score -= this.dist(passer, target) * 0.15;
    score *= behavior.passBias;
    return score;
  }

  private giveBall(p: InternalPlayer): void {
    const wasPass =
      this.flight.passerId &&
      this.flight.passTargetId &&
      !this.flight.isShot &&
      this.ball.free;

    if (wasPass && p.id !== this.flight.passTargetId) {
      const passer = this.getPlayer(this.flight.passerId!);
      if (passer && p.teamIndex !== passer.teamIndex) {
        this.setMessage(`${p.name} intercepts ${passer.name}'s pass!`, 1.6);
      }
    } else if (wasPass && p.id === this.flight.passTargetId) {
      this.setMessage(`✓ ${p.name} receives the pass`, 1.2);
    }

    this.ball.ownerId = p.id;
    this.ball.free = false;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.flight = { isShot: false, shooterId: null, passerId: null, passTargetId: null };
    this.recordTouch(p);
  }

  private releaseBall(): void {
    this.ball.ownerId = null;
    this.ball.free = true;
  }

  private canReceivePass(p: InternalPlayer): boolean {
    if (this.passBlockTimer > 0 && p.id === this.passBlockId) return false;
    return true;
  }

  private isInGoalMouth(y: number): boolean {
    return y > PITCH_H / 2 - GOAL_HALF && y < PITCH_H / 2 + GOAL_HALF;
  }

  private isBallThreateningGoal(defendingTeam: 0 | 1): boolean {
    if (!this.flight.isShot) return false;
    if (defendingTeam === 0) return this.ball.vx < -20 && this.ball.x < PENALTY_DEPTH;
    return this.ball.vx > 20 && this.ball.x > PITCH_W - PENALTY_DEPTH;
  }

  private isBallInGkArea(gk: InternalPlayer): boolean {
    if (gk.homeGoalX === 0) return this.ball.x < PENALTY_DEPTH;
    return this.ball.x > PITCH_W - PENALTY_DEPTH;
  }

  private getPlayer(id: string): InternalPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }

  private setMessage(msg: string, holdSeconds = 1.5, force = false): void {
    if (force || this.messageHold <= 0 || this.phase === 'goal') {
      this.message = msg;
      this.messageHold = holdSeconds;
    }
  }

  private moveToward(p: FieldPlayer, tx: number, ty: number, speed: number): void {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const step = Math.min(speed, len);
    p.x += (dx / len) * step;
    p.y += (dy / len) * step;
  }

  private dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}

function orderLineup(players: MatchTeamInput['players']): MatchTeamInput['players'] {
  const gk = players.find((p) => p.position === 'GK');
  const defs = players.filter((p) => p.position === 'DEF');
  const mids = players.filter((p) => p.position === 'MID');
  const fwds = players.filter((p) => p.position === 'FWD');
  const rest = [...defs, ...mids, ...fwds];
  const ordered = [gk, ...rest].filter(Boolean) as MatchTeamInput['players'];
  return ordered.slice(0, 5);
}

export function teamToMatchInput(team: {
  id: string;
  name: string;
  color: string;
  players: Array<{ id: string; name: string; stats: PlayerStats; position: Position; playstyle: Playstyle }>;
  lineup: string[];
}): MatchTeamInput {
  const picked = team.lineup
    .map((id) => team.players.find((p) => p.id === id))
    .filter(Boolean) as Array<{
    id: string;
    name: string;
    stats: PlayerStats;
    position: Position;
    playstyle: Playstyle;
  }>;

  const fallback = team.players.slice(0, 5);
  const players = (picked.length >= 5 ? picked : fallback).map((p) => ({
    id: p.id,
    name: p.name,
    stats: p.stats,
    position: p.position,
    playstyle: p.playstyle,
  }));

  return { id: team.id, name: team.name, color: team.color, players };
}
