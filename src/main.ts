import './style.css';
import { destroyMatch, startMatch } from './game/Game.ts';
import { teamToMatchInput } from './game/match/MatchEngine.ts';
import { GameState } from './state/GameState.ts';
import { Hub } from './ui/Hub.ts';
import { SquadScreen } from './ui/Squad.ts';
import { TransfersScreen } from './ui/Transfers.ts';

const appEl = document.querySelector<HTMLElement>('#app')!;
const hubEl = document.querySelector<HTMLElement>('#hub')!;
const squadEl = document.querySelector<HTMLElement>('#squad')!;
const transfersEl = document.querySelector<HTMLElement>('#transfers')!;
const gameContainer = document.querySelector<HTMLElement>('#game-container')!;
const matchBackBtn = document.querySelector<HTMLButtonElement>('#match-back')!;

const state = GameState.load();

function hideScreens(): void {
  hubEl.style.display = 'none';
  squadEl.style.display = 'none';
  transfersEl.style.display = 'none';
}

function showHub(): void {
  appEl.classList.remove('match-mode');
  destroyMatch();
  gameContainer.innerHTML = '';
  hideScreens();
  hubEl.style.display = '';
  window.scrollTo(0, 0);
  hub.render();
}

function showSquad(): void {
  hideScreens();
  squadEl.style.display = 'flex';
  window.scrollTo(0, 0);
  squad.render();
}

function showTransfers(): void {
  hideScreens();
  transfersEl.style.display = 'flex';
  window.scrollTo(0, 0);
  transfers.render();
}

function showMatchView(): void {
  appEl.classList.add('match-mode');
  window.scrollTo(0, 0);
}

function launchMatch(): void {
  const fixture = state.getNextFixture();
  if (!fixture) {
    alert('ไม่มีแมตช์ถัดไป — ลองกด Reset Save');
    return;
  }

  const homeTeam = state.getTeam(fixture.homeTeamId);
  const awayTeam = state.getTeam(fixture.awayTeamId);
  if (!homeTeam || !awayTeam) {
    alert('ไม่พบข้อมูลทีม — ลองกด Reset Save');
    return;
  }

  hubEl.style.display = 'none';
  squadEl.style.display = 'none';
  transfersEl.style.display = 'none';
  showMatchView();

  try {
    startMatch(gameContainer, {
      home: teamToMatchInput(homeTeam),
      away: teamToMatchInput(awayTeam),
      onFinish: (homeScore, awayScore) => {
        state.recordPlayerMatchResult({
          homeScore,
          awayScore,
          homeTeamId: fixture.homeTeamId,
          awayTeamId: fixture.awayTeamId,
        });
        showHub();
      },
    });
  } catch (error) {
    console.error('Failed to start match', error);
    showHub();
    alert('เปิดแมตช์ไม่สำเร็จ — ดู console แล้วลองใหม่');
  }
}

matchBackBtn.addEventListener('click', () => {
  destroyMatch();
  showHub();
});

const hub = new Hub(hubEl, state, launchMatch, showSquad, showTransfers);
const squad = new SquadScreen(squadEl, state, showHub);
const transfers = new TransfersScreen(transfersEl, state, showHub);

squadEl.style.display = 'none';
transfersEl.style.display = 'none';
showHub();
