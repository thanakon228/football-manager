import type { Player, PlayerStats, Position, Team } from './types.ts';
import { rollPlaystyle } from './playstyles.ts';
import { randInt, uid } from '../utils/random.ts';

const FIRST_NAMES = [
  'Somchai', 'Arthit', 'Niran', 'Kittisak', 'Prasert', 'Anan', 'Boon', 'Chai',
  'Diego', 'Marco', 'Lucas', 'Pedro', 'Yuki', 'Kenji', 'Omar', 'Felix',
];

const LAST_NAMES = [
  'Srisai', 'Kaew', 'Thong', 'Boonma', 'Rattan', 'Silva', 'Santos', 'Kim',
  'Muller', 'Rossi', 'Chen', 'Patel', 'Novak', 'Ali', 'Costa', 'Park',
];

const TEAM_NAMES = [
  'Bangkok United', 'Chiangmai FC', 'Phuket Wave', 'Ayutthaya Kings',
  'Isan Thunder', 'Pattaya Sharks', 'Krabi Eagles', 'Khonkaen Stars',
];

const TEAM_COLORS = [
  ['#e63946', '#f1faee'],
  ['#1d3557', '#a8dadc'],
  ['#2a9d8f', '#e9c46a'],
  ['#e76f51', '#264653'],
  ['#7209b7', '#f72585'],
  ['#0077b6', '#90e0ef'],
  ['#606c38', '#fefae0'],
  ['#bc4749', '#6a994e'],
];

function calcOverall(stats: PlayerStats): number {
  const weights = { pace: 0.2, shoot: 0.25, pass: 0.2, tackle: 0.2, stamina: 0.15 };
  const raw =
    stats.pace * weights.pace +
    stats.shoot * weights.shoot +
    stats.pass * weights.pass +
    stats.tackle * weights.tackle +
    stats.stamina * weights.stamina;
  return Math.round(raw);
}

function statForPosition(position: Position, key: keyof PlayerStats): number {
  const base = randInt(35, 75);
  const boosts: Record<Position, Partial<PlayerStats>> = {
    GK: { tackle: 20, shoot: -25, pace: -10 },
    DEF: { tackle: 15, shoot: -10 },
    MID: { pass: 12, stamina: 8 },
    FWD: { shoot: 18, pace: 10, tackle: -10 },
  };
  const boost = boosts[position][key] ?? 0;
  return Math.max(20, Math.min(99, base + boost + randInt(-5, 5)));
}

export function createPlayer(position: Position, age?: number): Player {
  const stats: PlayerStats = {
    pace: statForPosition(position, 'pace'),
    shoot: statForPosition(position, 'shoot'),
    pass: statForPosition(position, 'pass'),
    tackle: statForPosition(position, 'tackle'),
    stamina: statForPosition(position, 'stamina'),
  };
  const playerAge = age ?? randInt(18, 32);
  const overall = calcOverall(stats);
  return {
    id: uid('player'),
    name: `${pickName(FIRST_NAMES)} ${pickName(LAST_NAMES)}`,
    age: playerAge,
    position,
    playstyle: rollPlaystyle(position),
    stats,
    overall,
    salary: overall * 500,
    value: overall * 10_000,
  };
}

function pickName(pool: string[]): string {
  return pool[randInt(0, pool.length - 1)]!;
}

function squadTemplate(): Position[] {
  return ['GK', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'DEF', 'MID', 'FWD', 'FWD', 'GK', 'DEF', 'MID', 'FWD'];
}

export function createTeam(name: string, color: string, secondaryColor: string): Team {
  const players = squadTemplate().map((pos) => createPlayer(pos));
  const lineup = pickLineup(players);
  return { id: uid('team'), name, color, secondaryColor, players, lineup };
}

function pickLineup(players: Player[]): string[] {
  const gk = players.find((p) => p.position === 'GK')!;
  const outfield = players
    .filter((p) => p.position !== 'GK')
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 4);
  return [gk.id, ...outfield.map((p) => p.id)];
}

export function createLeagueTeams(count = 8): Team[] {
  return TEAM_NAMES.slice(0, count).map((name, i) => {
    const [color, secondaryColor] = TEAM_COLORS[i]!;
    return createTeam(name, color, secondaryColor);
  });
}
