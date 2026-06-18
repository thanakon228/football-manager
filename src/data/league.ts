import type { Fixture, LeagueTableEntry, Team } from './types.ts';
import { uid } from '../utils/random.ts';

export function createRoundRobinFixtures(teams: Team[]): Fixture[] {
  const ids = teams.map((t) => t.id);
  const n = ids.length;
  if (n % 2 !== 0) ids.push('BYE');

  const slots = ids.length;
  const rounds = slots - 1;
  const fixtures: Fixture[] = [];
  let week = 1;
  const rotating = ids.slice(1);

  for (let round = 0; round < rounds; round++) {
    const pairings: Array<[string, string]> = [];
    const home = ids[0]!;
    const away = rotating[round % rotating.length]!;
    if (home !== 'BYE' && away !== 'BYE') pairings.push([home, away]);

    for (let i = 1; i < slots / 2; i++) {
      const h = rotating[(round + i) % rotating.length]!;
      const a = rotating[(round + slots - 1 - i) % rotating.length]!;
      if (h !== 'BYE' && a !== 'BYE') pairings.push([h, a]);
    }

    for (const [homeTeamId, awayTeamId] of pairings) {
      fixtures.push({
        id: uid('fixture'),
        homeTeamId,
        awayTeamId,
        homeScore: null,
        awayScore: null,
        played: false,
        week,
      });
    }
    week++;
  }

  // Second leg (reverse home/away)
  const firstLeg = [...fixtures];
  for (const f of firstLeg) {
    fixtures.push({
      id: uid('fixture'),
      homeTeamId: f.awayTeamId,
      awayTeamId: f.homeTeamId,
      homeScore: null,
      awayScore: null,
      played: false,
      week,
    });
    week++;
  }

  return fixtures;
}

export function createInitialTable(teams: Team[]): LeagueTableEntry[] {
  return teams.map((team) => ({
    teamId: team.id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    points: 0,
  }));
}

export function getNextFixture(fixtures: Fixture[], teamId: string): Fixture | undefined {
  return fixtures.find((f) => !f.played && (f.homeTeamId === teamId || f.awayTeamId === teamId));
}

export function applyResult(
  table: LeagueTableEntry[],
  homeTeamId: string,
  awayTeamId: string,
  homeScore: number,
  awayScore: number,
): LeagueTableEntry[] {
  const updated = table.map((row) => ({ ...row }));

  const home = updated.find((r) => r.teamId === homeTeamId)!;
  const away = updated.find((r) => r.teamId === awayTeamId)!;

  home.played++;
  away.played++;
  home.gf += homeScore;
  home.ga += awayScore;
  away.gf += awayScore;
  away.ga += homeScore;

  if (homeScore > awayScore) {
    home.won++;
    home.points += 3;
    away.lost++;
  } else if (homeScore < awayScore) {
    away.won++;
    away.points += 3;
    home.lost++;
  } else {
    home.drawn++;
    away.drawn++;
    home.points++;
    away.points++;
  }

  return updated.sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga));
}

export function simulateOtherFixtures(
  fixtures: Fixture[],
  week: number,
  playerTeamId: string,
): Array<{ fixtureId: string; homeScore: number; awayScore: number }> {
  const results: Array<{ fixtureId: string; homeScore: number; awayScore: number }> = [];
  for (const f of fixtures) {
    if (f.played || f.week !== week) continue;
    if (f.homeTeamId === playerTeamId || f.awayTeamId === playerTeamId) continue;
    const homeScore = randomScore();
    const awayScore = randomScore();
    results.push({ fixtureId: f.id, homeScore, awayScore });
  }
  return results;
}

function randomScore(): number {
  const r = Math.random();
  if (r < 0.25) return 0;
  if (r < 0.55) return 1;
  if (r < 0.8) return 2;
  return 3;
}
