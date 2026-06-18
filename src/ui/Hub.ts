import { playstyleShort } from '../data/playstyles.ts';
import type { GameState } from '../state/GameState.ts';

export class Hub {
  private root: HTMLElement;
  private state: GameState;
  private onPlayMatch: () => void;
  private onOpenSquad: () => void;
  private onOpenTransfers: () => void;

  constructor(
    root: HTMLElement,
    state: GameState,
    onPlayMatch: () => void,
    onOpenSquad: () => void,
    onOpenTransfers: () => void,
  ) {
    this.root = root;
    this.state = state;
    this.onPlayMatch = onPlayMatch;
    this.onOpenSquad = onOpenSquad;
    this.onOpenTransfers = onOpenTransfers;
  }

  render(): void {
    const data = this.state.snapshot;
    const team = this.state.playerTeam;
    const next = this.state.getNextFixture();
    const opponent = next
      ? this.state.getTeam(next.homeTeamId === team.id ? next.awayTeamId : next.homeTeamId)
      : undefined;
    const isHome = next?.homeTeamId === team.id;
    const rank = data.table.findIndex((r) => r.teamId === team.id) + 1;

    this.root.innerHTML = `
      <header class="hub-header">
        <div class="club-badge" style="--club:${team.color}">${team.name.slice(0, 2).toUpperCase()}</div>
        <div>
          <h1>${team.name}</h1>
          <p class="sub">Season ${data.season} · Week ${data.currentWeek} · Rank #${rank || '-'}</p>
        </div>
        <div class="money">$${formatMoney(data.money)}</div>
      </header>

      <nav class="hub-nav">
        <button type="button" class="btn" id="btn-squad">Manage Squad</button>
        <button type="button" class="btn" id="btn-transfers">Transfers</button>
      </nav>

      <section class="card next-match">
        <h2>Next Match</h2>
        ${
          next && opponent
            ? `<p class="fixture">${isHome ? '🏠 Home' : '✈️ Away'} vs <strong>${opponent.name}</strong></p>
               <button type="button" class="btn primary" id="btn-play">Play Match</button>`
            : `<p class="fixture">Season complete! 🏆</p>
               <button type="button" class="btn" id="btn-reset">New Season</button>`
        }
      </section>

      <section class="card">
        <h2>Lineup Preview</h2>
        <ul class="squad-list">
          ${team.lineup
            .map((id) => team.players.find((p) => p.id === id))
            .filter(Boolean)
            .map(
              (p) => `
            <li>
              <span class="pos">${p!.position}</span>
              <span class="name">${p!.name} <span class="style-tag inline">${playstyleShort(p!.playstyle)}</span></span>
              <span class="ovr">${p!.overall}</span>
            </li>`,
            )
            .join('')}
        </ul>
      </section>

      <section class="card">
        <h2>League Table</h2>
        <table class="table">
          <thead><tr><th>#</th><th>Team</th><th>P</th><th>GD</th><th>Pts</th></tr></thead>
          <tbody>
            ${data.table
              .map((row, i) => {
                const t = this.state.getTeam(row.teamId);
                const gd = row.gf - row.ga;
                const highlight = row.teamId === team.id ? ' class="you"' : '';
                return `<tr${highlight}><td>${i + 1}</td><td>${t?.name ?? '?'}</td><td>${row.played}</td><td>${gd >= 0 ? '+' : ''}${gd}</td><td>${row.points}</td></tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </section>

      <footer class="hub-footer">
        <button type="button" class="btn ghost" id="btn-new-game">Reset Save</button>
      </footer>
    `;

    this.root.querySelector('#btn-play')?.addEventListener('click', () => this.onPlayMatch());
    this.root.querySelector('#btn-squad')?.addEventListener('click', () => this.onOpenSquad());
    this.root.querySelector('#btn-transfers')?.addEventListener('click', () => this.onOpenTransfers());
    this.root.querySelector('#btn-reset')?.addEventListener('click', () => {
      this.state.reset();
      this.render();
    });
    this.root.querySelector('#btn-new-game')?.addEventListener('click', () => {
      if (confirm('ลบ save และเริ่มใหม่?')) {
        this.state.reset();
        this.render();
      }
    });
  }
}

function formatMoney(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}
