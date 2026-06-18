import type { Player } from '../data/types.ts';
import { PLAYSTYLE_LABELS, playstyleShort } from '../data/playstyles.ts';
import type { GameState } from '../state/GameState.ts';

export class SquadScreen {
  private root: HTMLElement;
  private state: GameState;
  private onBack: () => void;
  private draftLineup: string[] = [];

  constructor(root: HTMLElement, state: GameState, onBack: () => void) {
    this.root = root;
    this.state = state;
    this.onBack = onBack;
  }

  render(): void {
    const team = this.state.playerTeam;
    this.draftLineup = [...team.lineup];

    this.root.innerHTML = `
      <header class="screen-header">
        <button type="button" class="btn ghost" id="btn-back">← Hub</button>
        <div>
          <h1>Squad</h1>
          <p class="sub">${team.name} · เลือก 5 คน (1 GK + 4 outfield)</p>
        </div>
      </header>

      <section class="card">
        <h2>Starting XI <span class="muted">${this.draftLineup.length}/5</span></h2>
        <ul class="lineup-slots" id="lineup-slots">
          ${this.renderLineupSlots(team)}
        </ul>
      </section>

      <section class="card">
        <h2>All Players</h2>
        <ul class="squad-pick-list" id="squad-pick">
          ${team.players
            .sort((a, b) => b.overall - a.overall)
            .map((p) => this.renderPickRow(p))
            .join('')}
        </ul>
      </section>

      <footer class="screen-footer">
        <p class="hint" id="squad-hint"></p>
        <button type="button" class="btn primary" id="btn-save-lineup">Save Lineup</button>
      </footer>
    `;

    this.bindEvents(team);
    this.refreshUi(team);
  }

  private renderLineupSlots(team: { players: Player[] }): string {
    const slots = ['GK', 'DEF', 'MID', 'FWD', 'FWD'];
    return slots
      .map((label, i) => {
        const id = this.draftLineup[i];
        const p = id ? team.players.find((x) => x.id === id) : undefined;
        return `
          <li class="lineup-slot ${p ? 'filled' : 'empty'}">
            <span class="slot-label">${label}</span>
            ${
              p
                ? `<span class="slot-name">${p.name}</span>
                   <span class="slot-style">${playstyleShort(p.playstyle)}</span>
                   <span class="ovr">${p.overall}</span>`
                : `<span class="slot-name muted">ว่าง</span>`
            }
          </li>`;
      })
      .join('');
  }

  private renderPickRow(p: Player): string {
    const selected = this.draftLineup.includes(p.id);
    return `
      <li class="pick-row ${selected ? 'selected' : ''}" data-id="${p.id}">
        <span class="pos">${p.position}</span>
        <div class="pick-info">
          <span class="name">${p.name}</span>
          <span class="style-tag">${PLAYSTYLE_LABELS[p.playstyle]}</span>
        </div>
        <span class="ovr">${p.overall}</span>
        <span class="pick-action">${selected ? '✓' : '+'}</span>
      </li>`;
  }

  private bindEvents(team: { players: Player[] }): void {
    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.onBack());

    this.root.querySelector('#squad-pick')?.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
      if (!row) return;
      this.togglePlayer(row.dataset.id!, team.players);
    });

    this.root.querySelector('#btn-save-lineup')?.addEventListener('click', () => {
      const result = this.state.setLineup(this.draftLineup);
      const hint = this.root.querySelector('#squad-hint');
      if (result.ok) {
        if (hint) hint.textContent = 'บันทึกแล้ว ✓';
        this.onBack();
      } else if (hint) {
        hint.textContent = result.error ?? 'บันทึกไม่สำเร็จ';
      }
    });
  }

  private togglePlayer(id: string, players: Player[]): void {
    const player = players.find((p) => p.id === id);
    if (!player) return;

    if (this.draftLineup.includes(id)) {
      this.draftLineup = this.draftLineup.filter((x) => x !== id);
    } else if (this.draftLineup.length >= 5) {
      const hint = this.root.querySelector('#squad-hint');
      if (hint) hint.textContent = 'เต็มแล้ว — เอาคนออกก่อน';
      return;
    } else {
      if (player.position === 'GK') {
        this.draftLineup = this.draftLineup.filter((pid) => {
          const p = players.find((x) => x.id === pid);
          return p?.position !== 'GK';
        });
      }
      this.draftLineup.push(id);
    }

    this.refreshUi({ players });
  }

  private refreshUi(team: { players: Player[] }): void {
    const slots = this.root.querySelector('#lineup-slots');
    const pick = this.root.querySelector('#squad-pick');
    if (slots) slots.innerHTML = this.renderLineupSlots(team);
    if (pick) {
      pick.innerHTML = team.players
        .sort((a, b) => b.overall - a.overall)
        .map((p) => this.renderPickRow(p))
        .join('');
    }

    const gkCount = this.draftLineup.filter((id) => team.players.find((p) => p.id === id)?.position === 'GK').length;
    const hint = this.root.querySelector('#squad-hint');
    if (hint && this.draftLineup.length < 5) {
      hint.textContent = `เลือกอีก ${5 - this.draftLineup.length} คน${gkCount === 0 ? ' (ต้องมี GK)' : ''}`;
    } else if (hint && gkCount !== 1) {
      hint.textContent = 'ต้องมี GK 1 คน';
    } else if (hint) {
      hint.textContent = 'พร้อมบันทึก';
    }
  }
}
