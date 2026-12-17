import type { SacrificeCandidate, UserColor } from '../types/chess';
import type { SacrificeWorkerRequest, SacrificeWorkerResponse } from './sacrificeWorker';

interface PendingJob {
  resolve: (candidates: SacrificeCandidate[]) => void;
  reject: (err: Error) => void;
}

export class SacrificeWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingJob>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./sacrificeWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<SacrificeWorkerResponse>) => {
        const { id, candidates, error } = event.data;
        const job = this.pending.get(id);
        if (!job) return;
        this.pending.delete(id);
        if (error) {
          job.reject(new Error(error));
        } else {
          job.resolve(candidates ?? []);
        }
      };
      this.worker.onerror = (event) => {
        const err = new Error(event.message || 'Sacrifice filter worker crashed');
        for (const job of this.pending.values()) {
          job.reject(err);
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  analyzeGame(pgn: string, userColor: UserColor): Promise<SacrificeCandidate[]> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<SacrificeCandidate[]>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const req: SacrificeWorkerRequest = { id, pgn, userColor };
      worker.postMessage(req);
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const job of this.pending.values()) {
      job.reject(new DOMException('Cancelled', 'AbortError'));
    }
    this.pending.clear();
  }
}
