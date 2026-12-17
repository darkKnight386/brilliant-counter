import { findSacrificeCandidatesFromPgn } from '../engine/sacrificeFilter';
import type { SacrificeCandidate, UserColor } from '../types/chess';

export interface SacrificeWorkerRequest {
  id: number;
  pgn: string;
  userColor: UserColor;
}

export interface SacrificeWorkerResponse {
  id: number;
  candidates?: SacrificeCandidate[];
  error?: string;
}

self.onmessage = (event: MessageEvent<SacrificeWorkerRequest>) => {
  const { id, pgn, userColor } = event.data;
  try {
    const candidates = findSacrificeCandidatesFromPgn(pgn, userColor);
    const response: SacrificeWorkerResponse = { id, candidates };
    self.postMessage(response);
  } catch (err) {
    const response: SacrificeWorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'Failed to parse game PGN',
    };
    self.postMessage(response);
  }
};
