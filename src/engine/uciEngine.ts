import { parseUciInfoLine, type ParsedUciInfo } from './uciParser';

export interface EngineAnalysisResult {
  bestMove: string | null;
  lines: ParsedUciInfo[];
}

export interface AnalyzePositionOptions {
  searchMoves?: string[];
}

export interface UciEngineAdapter {
  newGame?: (signal?: AbortSignal) => Promise<void>;
  analyzePosition(
    fen: string,
    depth: number,
    multiPv: number,
    signal?: AbortSignal,
    options?: AnalyzePositionOptions
  ): Promise<EngineAnalysisResult>;
  terminate(): void;
}

export interface LineTransport {
  send: (command: string) => void;
  subscribe: (onLine: (line: string) => void) => void;
  onError?: (cb: (message: string) => void) => void;
  terminate: () => void;
}

export class EngineLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineLoadError';
  }
}

export function createLineBasedUciEngine(transport: LineTransport): UciEngineAdapter {
  let currentMultiPv = 1;
  let terminated = false;
  let activeLineConsumer: ((line: string) => void) | null = null;
  let activeErrorRejecter: ((err: Error) => void) | null = null;
  let queue: Promise<void> = Promise.resolve();

  const failActive = (message: string) => {
    const reject = activeErrorRejecter;
    activeLineConsumer = null;
    activeErrorRejecter = null;
    reject?.(new EngineLoadError(message));
  };

  transport.subscribe((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    if (line.startsWith('info string CRITICAL ERROR:')) {
      failActive(line);
      return;
    }
    activeLineConsumer?.(line);
  });

  transport.onError?.((message) => {
    if (!terminated) {
      failActive(message);
    }
  });

  function waitForToken(
    expectedToken: string,
    sendCommands: string[],
    timeoutMs = 20000
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (terminated) {
        reject(new EngineLoadError('Stockfish engine was terminated.'));
        return;
      }

      const timer = setTimeout(() => {
        activeLineConsumer = null;
        activeErrorRejecter = null;
        reject(new EngineLoadError(`Stockfish timed out waiting for "${expectedToken}".`));
      }, timeoutMs);

      activeErrorRejecter = (err) => {
        clearTimeout(timer);
        reject(err);
      };

      activeLineConsumer = (line) => {
        if (line === expectedToken || line.startsWith(`${expectedToken} `)) {
          clearTimeout(timer);
          activeLineConsumer = null;
          activeErrorRejecter = null;
          resolve();
        }
      };

      for (const cmd of sendCommands) {
        transport.send(cmd);
      }
    });
  }

  const readyPromise = (async () => {
    await waitForToken('uciok', ['uci']);
    await waitForToken('readyok', ['isready']);
  })();

  async function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const prev = queue;
    let release!: () => void;
    queue = new Promise<void>((res) => {
      release = res;
    });
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
    }
  }

  return {
    newGame(signal) {
      return runExclusive(async () => {
        await readyPromise;
        if (terminated) {
          throw new EngineLoadError('Stockfish engine has been terminated.');
        }
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        await waitForToken('readyok', ['ucinewgame', 'isready']);
      });
    },

    analyzePosition(fen, depth, multiPv, signal, options) {
      return runExclusive(async () => {
        await readyPromise;

        if (terminated) {
          throw new EngineLoadError('Stockfish engine has been terminated.');
        }
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        if (multiPv !== currentMultiPv) {
          await waitForToken('readyok', [
            `setoption name MultiPV value ${multiPv}`,
            'isready',
          ]);
          currentMultiPv = multiPv;
        }

        return new Promise<EngineAnalysisResult>((resolve, reject) => {
          const bestByMultiPv = new Map<number, ParsedUciInfo>();
          let aborted = false;

          const cleanup = () => {
            signal?.removeEventListener('abort', onAbort);
            activeLineConsumer = null;
            activeErrorRejecter = null;
          };

          const onAbort = () => {
            aborted = true;
            try {
              transport.send('stop');
            } catch {
              // ignore
            }
            cleanup();
            reject(new DOMException('Aborted', 'AbortError'));
          };

          signal?.addEventListener('abort', onAbort, { once: true });

          activeErrorRejecter = (err) => {
            aborted = true;
            cleanup();
            reject(err);
          };

          activeLineConsumer = (line) => {
            if (aborted) return;

            if (line.startsWith('info ')) {
              const info = parseUciInfoLine(line);
              if (!info || info.multiPv > multiPv) return;

              const prev = bestByMultiPv.get(info.multiPv);
              if (
                !prev ||
                info.depth > prev.depth ||
                (info.depth === prev.depth && prev.bound !== null && info.bound === null)
              ) {
                bestByMultiPv.set(info.multiPv, info);
              }
              return;
            }

            if (line.startsWith('bestmove ')) {
              const parts = line.split(/\s+/);
              const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
              const lines = Array.from(bestByMultiPv.values()).sort(
                (a, b) => a.multiPv - b.multiPv
              );
              cleanup();
              resolve({ bestMove, lines });
            }
          };

          transport.send(`position fen ${fen}`);
          const searchMoves = options?.searchMoves?.filter(Boolean);
          const goCmd =
            searchMoves && searchMoves.length > 0
              ? `go depth ${depth} searchmoves ${searchMoves.join(' ')}`
              : `go depth ${depth}`;
          transport.send(goCmd);
        });
      });
    },

    terminate() {
      terminated = true;
      activeLineConsumer = null;
      activeErrorRejecter = null;
      transport.terminate();
    },
  };
}
