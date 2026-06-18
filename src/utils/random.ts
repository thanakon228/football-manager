export function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function randFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

export function pickOne<T>(items: T[]): T {
  return items[randInt(0, items.length - 1)]!;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function chance(percent: number): boolean {
  return Math.random() * 100 < percent;
}
