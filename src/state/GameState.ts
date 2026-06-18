import type { Fixture, MatchResult, Player, SaveData, Team } from '../data/types.ts';
import { createLeagueTeams } from '../data/generator.ts';
import { migratePlayer } from '../data/playstyles.ts';
import {
  getTransferListings,
  MAX_SQUAD_SIZE,
  MIN_SQUAD_SIZE,
  sellPrice,
  type TransferListing,
} from '../data/transfers.ts';
import {
  applyResult,
  createInitialTable,
  createRoundRobinFixtures,
  getNextFixture,
  simulateOtherFixtures,
} from '../data/league.ts';

const STORAGE_KEY = 'football-manager-save-v1';

export class GameState {
  private data: SaveData;

  private constructor(data: SaveData) {
    this.data = data;
  }

  static load(): GameState {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const state = new GameState(JSON.parse(raw) as SaveData);
        state.migrateSave();
        return state;
      } catch {
        // fall through to new game
      }
    }
    return GameState.newGame();
  }

  static newGame(): GameState {
    const state = new GameState(GameState.createSaveData());
    state.persist();
    return state;
  }

  private static createSaveData(): SaveData {
    const teams = createLeagueTeams(8);
    const playerTeamId = teams[0]!.id;
    const fixtures = createRoundRobinFixtures(teams);
    return {
      playerTeamId,
      teams,
      money: 500_000,
      currentWeek: 1,
      fixtures,
      table: createInitialTable(teams),
      season: 1,
    };
  }

  persist(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  }

  reset(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.data = GameState.createSaveData();
    this.persist();
  }

  get snapshot(): SaveData {
    return this.data;
  }

  get playerTeam(): Team {
    return this.data.teams.find((t) => t.id === this.data.playerTeamId)!;
  }

  getTeam(id: string): Team | undefined {
    return this.data.teams.find((t) => t.id === id);
  }

  getNextFixture(): Fixture | undefined {
    return getNextFixture(this.data.fixtures, this.data.playerTeamId);
  }

  getTransferList(): TransferListing[] {
    return getTransferListings(this.data.teams, this.data.playerTeamId);
  }

  buyPlayer(playerId: string, fromTeamId: string): { ok: boolean; error?: string } {
    const team = this.playerTeam;
    if (team.players.length >= MAX_SQUAD_SIZE) {
      return { ok: false, error: `Squad เต็มแล้ว (สูงสุด ${MAX_SQUAD_SIZE} คน)` };
    }

    const fromTeam = this.getTeam(fromTeamId);
    if (!fromTeam || fromTeamId === team.id) {
      return { ok: false, error: 'ไม่พบทีมต้นทาง' };
    }

    const player = fromTeam.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'ไม่พบนักเตะ' };
    }

    if (fromTeam.lineup.includes(playerId)) {
      return { ok: false, error: 'นักเตะคนนี้อยู่ใน lineup ของทีมนั้น' };
    }

    if (this.data.money < player.value) {
      return { ok: false, error: `เงินไม่พอ (ต้องการ $${formatMoney(player.value)})` };
    }

    this.data.money -= player.value;
    this.data.teams = this.data.teams.map((t) => {
      if (t.id === fromTeamId) {
        return { ...t, players: t.players.filter((p) => p.id !== playerId) };
      }
      if (t.id === team.id) {
        return { ...t, players: [...t.players, player] };
      }
      return t;
    });
    this.persist();
    return { ok: true };
  }

  sellPlayer(playerId: string): { ok: boolean; error?: string } {
    const team = this.playerTeam;
    const player = team.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'ไม่พบนักเตะในทีม' };
    }

    if (team.lineup.includes(playerId)) {
      return { ok: false, error: 'เอาออกจาก lineup ก่อนขาย' };
    }

    if (team.players.length <= MIN_SQUAD_SIZE) {
      return { ok: false, error: `ต้องมีอย่างน้อย ${MIN_SQUAD_SIZE} คนในทีม` };
    }

    const remaining = team.players.filter((p) => p.id !== playerId);
    const gkCount = remaining.filter((p) => p.position === 'GK').length;
    const lineupGks = team.lineup
      .map((id) => team.players.find((p) => p.id === id))
      .filter((p) => p?.position === 'GK').length;
    if (gkCount < lineupGks) {
      return { ok: false, error: 'ต้องมี GK สำรองอย่างน้อย 1 คน' };
    }

    const price = sellPrice(player);
    this.data.money += price;
    this.data.teams = this.data.teams.map((t) =>
      t.id === team.id ? { ...t, players: remaining } : t,
    );
    this.persist();
    return { ok: true };
  }

  getSellablePlayers(): Player[] {
    const team = this.playerTeam;
    const lineupSet = new Set(team.lineup);
    return team.players
      .filter((p) => !lineupSet.has(p.id))
      .sort((a, b) => b.overall - a.overall);
  }

  setLineup(lineup: string[]): { ok: boolean; error?: string } {
    const team = this.playerTeam;
    if (lineup.length !== 5) {
      return { ok: false, error: 'ต้องเลือก 5 คน (1 GK + 4 outfield)' };
    }

    const picked = lineup.map((id) => team.players.find((p) => p.id === id));
    if (picked.some((p) => !p)) {
      return { ok: false, error: 'มีนักเตะที่ไม่ได้อยู่ในทีม' };
    }

    const gks = picked.filter((p) => p!.position === 'GK');
    if (gks.length !== 1) {
      return { ok: false, error: 'ต้องมี GK 1 คนใน lineup' };
    }

    this.data.teams = this.data.teams.map((t) =>
      t.id === team.id ? { ...t, lineup: [...lineup] } : t,
    );
    this.persist();
    return { ok: true };
  }

  private migrateSave(): void {
    let changed = false;
    this.data.teams = this.data.teams.map((team) => {
      const players = team.players.map((p) => {
        if (p.playstyle) return p;
        changed = true;
        return migratePlayer(p);
      });
      const lineup = normalizeLineup(players, team.lineup);
      if (lineup.join() !== team.lineup.join()) changed = true;
      return { ...team, players, lineup };
    });
    if (changed) this.persist();
  }

  recordPlayerMatchResult(result: MatchResult): void {
    const fixture = this.data.fixtures.find(
      (f) =>
        !f.played &&
        f.homeTeamId === result.homeTeamId &&
        f.awayTeamId === result.awayTeamId,
    );
    if (!fixture) return;

    this.applyFixtureResult(fixture.id, result.homeScore, result.awayScore);

    const week = fixture.week;
    const others = simulateOtherFixtures(this.data.fixtures, week, this.data.playerTeamId);
    for (const o of others) {
      this.applyFixtureResult(o.fixtureId, o.homeScore, o.awayScore, false);
    }

    this.data.currentWeek = week + 1;
    this.addMatchIncome(result);
    this.persist();
  }

  private applyFixtureResult(
    fixtureId: string,
    homeScore: number,
    awayScore: number,
    sortTable = true,
  ): void {
    const fixture = this.data.fixtures.find((f) => f.id === fixtureId);
    if (!fixture || fixture.played) return;

    fixture.played = true;
    fixture.homeScore = homeScore;
    fixture.awayScore = awayScore;

    this.data.table = applyResult(
      this.data.table,
      fixture.homeTeamId,
      fixture.awayTeamId,
      homeScore,
      awayScore,
    );

    if (!sortTable) {
      // applyResult already sorts
    }
  }

  private addMatchIncome(result: MatchResult): void {
    const isHome = result.homeTeamId === this.data.playerTeamId;
    const isAway = result.awayTeamId === this.data.playerTeamId;
    if (!isHome && !isAway) return;

    const gf = isHome ? result.homeScore : result.awayScore;
    const ga = isHome ? result.awayScore : result.homeScore;

    let bonus = 50_000;
    if (gf > ga) bonus = 200_000;
    else if (gf === ga) bonus = 100_000;

    this.data.money += bonus + gf * 25_000;
  }
}

function formatMoney(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

function normalizeLineup(players: Team['players'], lineup: string[]): string[] {
  const valid = lineup.filter((id) => players.some((p) => p.id === id));
  const gk = valid
    .map((id) => players.find((p) => p.id === id))
    .find((p) => p?.position === 'GK');
  const gkFallback = players.find((p) => p.position === 'GK');
  const gkId = gk?.id ?? gkFallback?.id;

  const outfield = valid
    .filter((id) => id !== gkId)
    .concat(players.filter((p) => p.position !== 'GK' && !valid.includes(p.id)).map((p) => p.id))
    .slice(0, 4);

  if (!gkId) return players.slice(0, 5).map((p) => p.id);
  return [gkId, ...outfield];
}
