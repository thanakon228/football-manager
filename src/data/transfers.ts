import type { Player, Position, Team } from './types.ts';

export const MAX_SQUAD_SIZE = 20;
export const MIN_SQUAD_SIZE = 5;
export const SELL_PRICE_RATIO = 0.75;

export interface TransferListing {
  player: Player;
  teamId: string;
  teamName: string;
}

export function getTransferListings(teams: Team[], playerTeamId: string): TransferListing[] {
  const listings: TransferListing[] = [];

  for (const team of teams) {
    if (team.id === playerTeamId) continue;
    const lineupSet = new Set(team.lineup);
    for (const player of team.players) {
      if (lineupSet.has(player.id)) continue;
      listings.push({ player, teamId: team.id, teamName: team.name });
    }
  }

  return listings.sort((a, b) => b.player.overall - a.player.overall);
}

export function filterByPosition(listings: TransferListing[], position: Position | 'ALL'): TransferListing[] {
  if (position === 'ALL') return listings;
  return listings.filter((l) => l.player.position === position);
}

export function sellPrice(player: Player): number {
  return Math.round(player.value * SELL_PRICE_RATIO);
}
