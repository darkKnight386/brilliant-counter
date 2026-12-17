import openingPositions from '../data/openingPositions.json';

const OPENING_EPD_SET = new Set<string>(openingPositions as string[]);

export function normalizeEpd(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function isOpeningTheoryPosition(fen: string): boolean {
  return OPENING_EPD_SET.has(normalizeEpd(fen));
}

export function getOpeningBookSize(): number {
  return OPENING_EPD_SET.size;
}
