import type { Position } from '../data/types.ts';
import { PLAYSTYLE_LABELS, playstyleShort } from '../data/playstyles.ts';
import { MAX_SQUAD_SIZE, sellPrice } from '../data/transfers.ts';
import type { GameState } from '../state/GameState.ts';

type Tab = 'buy' | 'sell';
type PositionFilter = Position | 'ALL';

export class TransfersScreen {
  private root: HTMLElement;
  private state: GameState;
  private onBack: () => void;
  private tab: Tab = 'buy';
  private positionFilter: PositionFilter = 'ALL';
  private message = '';

  constructor(root: HTMLElement, state: GameState, onBack: () => void) {
    this.root = root;
    this.state = state;
    this.onBack = onBack;
  }

  render(): void {
    const team = this.state.playerTeam;
    const money = this.state.snapshot.money;

    this.root.innerHTML = `
      <header class="screen-header">
        <button type="button" class="btn ghost" id="btn-back">← Hub</button>
        <div>
          <h1>Transfer Market</h1>
          <p class="sub">${team.name} · ${team.players.length}/${MAX_SQUAD_SIZE} players · $${formatMoney(money)}</p>
        </div>
      </header>

      <div class="tab-bar">
        <button type="button" class="tab-btn ${this.tab === 'buy' ? 'active' : ''}" data-tab="buy">Buy</button>
        <button type="button" class="tab-btn ${this.tab === 'sell' ? 'active' : ''}" data-tab="sell">Sell</button>
      </div>

      ${
        this.tab === 'buy'
          ? `
        <div class="filter-bar">
          ${renderFilterBtn('ALL', 'ทั้งหมด', this.positionFilter)}
          ${renderFilterBtn('GK', 'GK', this.positionFilter)}
          ${renderFilterBtn('DEF', 'DEF', this.positionFilter)}
          ${renderFilterBtn('MID', 'MID', this.positionFilter)}
          ${renderFilterBtn('FWD', 'FWD', this.positionFilter)}
        </div>
        <section class="card">
          <h2>Available Players</h2>
          <ul class="transfer-list" id="transfer-list">
            ${this.renderBuyList()}
          </ul>
        </section>`
          : `
        <section class="card">
          <h2>Sell Players <span class="muted">(ไม่อยู่ใน lineup)</span></h2>
          <ul class="transfer-list" id="transfer-list">
            ${this.renderSellList()}
          </ul>
        </section>`
      }

      <p class="hint" id="transfer-hint">${this.message}</p>
    `;

    this.bindEvents();
  }

  private renderBuyList(): string {
    const listings = this.state.getTransferList();
    const filtered =
      this.positionFilter === 'ALL'
        ? listings
        : listings.filter((l) => l.player.position === this.positionFilter);

    if (filtered.length === 0) {
      return '<li class="transfer-empty">ไม่มีนักเตะในตลาด</li>';
    }

    const money = this.state.snapshot.money;
    const squadFull = this.state.playerTeam.players.length >= MAX_SQUAD_SIZE;

    return filtered
      .map((l) => {
        const p = l.player;
        const canAfford = money >= p.value;
        const disabled = squadFull || !canAfford;
        return `
          <li class="transfer-row">
            <span class="pos">${p.position}</span>
            <div class="transfer-info">
              <span class="name">${p.name}</span>
              <span class="transfer-meta">${l.teamName} · ${playstyleShort(p.playstyle)} · OVR ${p.overall}</span>
            </div>
            <span class="transfer-price">$${formatMoney(p.value)}</span>
            <button type="button" class="btn btn-sm ${canAfford && !squadFull ? 'buy' : ''}"
              data-action="buy" data-id="${p.id}" data-team="${l.teamId}"
              ${disabled ? 'disabled' : ''}>Buy</button>
          </li>`;
      })
      .join('');
  }

  private renderSellList(): string {
    const players = this.state.getSellablePlayers();
    if (players.length === 0) {
      return '<li class="transfer-empty">ไม่มีนักเตะที่ขายได้ — เอาออกจาก lineup ก่อน</li>';
    }

    return players
      .map((p) => {
        const price = sellPrice(p);
        return `
          <li class="transfer-row">
            <span class="pos">${p.position}</span>
            <div class="transfer-info">
              <span class="name">${p.name}</span>
              <span class="transfer-meta">${PLAYSTYLE_LABELS[p.playstyle]} · OVR ${p.overall} · อายุ ${p.age}</span>
            </div>
            <span class="transfer-price sell">$${formatMoney(price)}</span>
            <button type="button" class="btn btn-sm sell" data-action="sell" data-id="${p.id}">Sell</button>
          </li>`;
      })
      .join('');
  }

  private bindEvents(): void {
    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.onBack());

    this.root.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = (btn as HTMLElement).dataset.tab as Tab;
        this.message = '';
        this.render();
      });
    });

    this.root.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.positionFilter = (btn as HTMLElement).dataset.pos as PositionFilter;
        this.render();
      });
    });

    this.root.querySelector('#transfer-list')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
      if (!btn || btn.disabled) return;

      const id = btn.dataset.id!;
      const action = btn.dataset.action;

      if (action === 'buy') {
        const result = this.state.buyPlayer(id, btn.dataset.team!);
        this.message = result.ok ? `ซื้อสำเร็จ ✓` : (result.error ?? 'ซื้อไม่สำเร็จ');
      } else if (action === 'sell') {
        const player = this.state.playerTeam.players.find((p) => p.id === id);
        const price = player ? sellPrice(player) : 0;
        if (!confirm(`ขาย ${player?.name ?? 'นักเตะ'} ในราคา $${formatMoney(price)}?`)) return;
        const result = this.state.sellPlayer(id);
        this.message = result.ok ? `ขายสำเร็จ +$${formatMoney(price)}` : (result.error ?? 'ขายไม่สำเร็จ');
      }

      this.render();
    });
  }
}

function renderFilterBtn(pos: PositionFilter, label: string, active: PositionFilter): string {
  return `<button type="button" class="filter-btn ${active === pos ? 'active' : ''}" data-pos="${pos}">${label}</button>`;
}

function formatMoney(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}
