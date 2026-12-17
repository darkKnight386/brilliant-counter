import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import {
  createLineBasedUciEngine,
  EngineLoadError,
  type UciEngineAdapter,
} from '../engine/uciEngine';

export function getStockfishPoolSize(): number {
  const concurrency =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 2;
  return Math.min(BRILLIANT_CONFIG.MAX_ENGINE_WORKERS, Math.max(1, concurrency - 1));
}

export function getStockfishWorkerUrls(): { scriptUrl: string; wasmUrl: string } {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const scriptPath = `${normalizedBase}stockfish/stockfish-19-lite-single.js`;
  const wasmPath = `${normalizedBase}stockfish/stockfish-19-lite-single.wasm`;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  return {
    scriptUrl: new URL(scriptPath, origin).href,
    wasmUrl: new URL(wasmPath, origin).href,
  };
}

function createBrowserStockfishWorker(): UciEngineAdapter {
  const { scriptUrl, wasmUrl } = getStockfishWorkerUrls();
  const workerUrl = `${scriptUrl}#${encodeURIComponent(wasmUrl)}`;
  let worker: Worker;

  try {
    worker = new Worker(workerUrl);
  } catch (err) {
    throw new EngineLoadError(
      err instanceof Error ? `Failed to start Stockfish worker: ${err.message}` : 'Failed to start Stockfish worker.'
    );
  }

  let onLineCb: ((line: string) => void) | null = null;
  let onErrorCb: ((message: string) => void) | null = null;
  let hasFailed = false;

  const adapter = createLineBasedUciEngine({
    send: (cmd) => {
      if (hasFailed) return;
      worker.postMessage(cmd);
    },
    subscribe: (cb) => {
      onLineCb = cb;
    },
    onError: (cb) => {
      onErrorCb = cb;
    },
    terminate: () => {
      worker.terminate();
    },
  });

  worker.onmessage = (event: MessageEvent) => {
    if (typeof event.data === 'string') {
      onLineCb?.(event.data);
    }
  };

  worker.onerror = (event) => {
    hasFailed = true;
    const msg = event.message || 'Stockfish Web Worker encountered an error';
    console.error('Stockfish worker error:', msg);
    onErrorCb?.(msg);
  };

  return adapter;
}

export class StockfishPool {
  private readonly size: number;
  private idle: UciEngineAdapter[] = [];
  private allWorkers: UciEngineAdapter[] = [];
  private waiters: Array<(engine: UciEngineAdapter) => void> = [];
  private disposed = false;

  constructor(size = getStockfishPoolSize()) {
    this.size = Math.max(1, size);
  }

  async init(): Promise<void> {
    if (this.allWorkers.length > 0) return;

    try {
      for (let i = 0; i < this.size; i++) {
        const engine = createBrowserStockfishWorker();
        this.allWorkers.push(engine);
        this.idle.push(engine);
      }
      // Verify at least the first engine boots cleanly and responds to UCI
      const probe = this.idle[0];
      await probe.analyzePosition(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        1,
        1
      );
    } catch (err) {
      this.dispose();
      if (err instanceof EngineLoadError) throw err;
      throw new EngineLoadError(
        'Failed to load Stockfish WASM engine. Check that /stockfish/stockfish-19-lite-single.wasm is accessible.'
      );
    }
  }

  get workerCount(): number {
    return this.size;
  }

  private acquire(signal?: AbortSignal): Promise<UciEngineAdapter> {
    if (this.disposed) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    const available = this.idle.shift();
    if (available) {
      return Promise.resolve(available);
    }

    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const idx = this.waiters.indexOf(wrappedResolve);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      const wrappedResolve = (engine: UciEngineAdapter) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(engine);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(wrappedResolve);
    });
  }

  private release(engine: UciEngineAdapter): void {
    if (this.disposed) return;
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter(engine);
    } else {
      this.idle.push(engine);
    }
  }

  async runTask<T>(
    task: (engine: UciEngineAdapter) => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    await this.init();
    const engine = await this.acquire(signal);
    try {
      return await task(engine);
    } finally {
      this.release(engine);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.waiters = [];
    for (const w of this.allWorkers) {
      w.terminate();
    }
    this.allWorkers = [];
    this.idle = [];
  }
}
