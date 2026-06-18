export type Position = 'GK' | 'DEF' | 'MID' | 'FWD';

export type Playstyle =
  | 'Speedster'
  | 'Playmaker'
  | 'TargetMan'
  | 'Poacher'
  | 'BallWinner'
  | 'Anchor'
  | 'Fullback'
  | 'ShotStopper';

export interface PlayerStats {
  pace: number;
  shoot: number;
  pass: number;
  tackle: number;
  stamina: number;
}

export interface Player {
  id: string;
  name: string;
  age: number;
  position: Position;
  playstyle: Playstyle;
  stats: PlayerStats;
  overall: number;
  salary: number;
  value: number;
}

export interface Team {
  id: string;
  name: string;
  color: string;
  secondaryColor: string;
  players: Player[];
  /** Starting lineup — 5 player ids for MVP match engine */
  lineup: string[];
}

export interface Fixture {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  played: boolean;
  week: number;
}

export interface LeagueTableEntry {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export interface SaveData {
  playerTeamId: string;
  teams: Team[];
  money: number;
  currentWeek: number;
  fixtures: Fixture[];
  table: LeagueTableEntry[];
  season: number;
}

export interface MatchTeamInput {
  id: string;
  name: string;
  color: string;
  players: Array<{
    id: string;
    name: string;
    stats: PlayerStats;
    position: Position;
    playstyle: Playstyle;
  }>;
}

export interface MatchResult {
  homeScore: number;
  awayScore: number;
  homeTeamId: string;
  awayTeamId: string;
}
