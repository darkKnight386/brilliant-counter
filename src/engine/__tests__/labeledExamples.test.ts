import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import labeledExamples from '../../data/labeledExamples.json';
import { analyzePositionSacrifice } from '../sacrificeFilter';
import { evaluateCandidateWithEngine } from '../brilliantEvaluator';
import { createLineBasedUciEngine, type UciEngineAdapter } from '../uciEngine';
import type { UserColor } from '../../types/chess';

const require = createRequire(import.meta.url);

function createNodeStockfishAdapter(): UciEngineAdapter {
  const findEngine = require('stockfish').findEngine as (kind: string) => string;
  const enginePath = findEngine('lite-single');
  const child = spawn(process.execPath, [enginePath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let lineHandler: ((line: string) => void) | null = null;
  let buffer = '';

  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim()) lineHandler?.(line);
    }
  });

  return createLineBasedUciEngine({
    send: (cmd) => {
      if (!child.killed && child.stdin.writable) {
        child.stdin.write(`${cmd}\n`);
      }
    },
    subscribe: (cb) => {
      lineHandler = cb;
    },
    terminate: () => {
      try {
        child.stdin.write('quit\n');
      } catch {
        // ignore
      }
      child.kill();
    },
  });
}

describe('Labeled brilliant move benchmark examples', () => {
  it('matches all labeled examples with zero false positives and zero missed brilliants', async () => {
    const engine = createNodeStockfishAdapter();
    try {
      for (const example of labeledExamples) {
        const cand = analyzePositionSacrifice({
          fenBefore: example.fen,
          san: example.san,
          ply: 20,
          moveNumber: 10,
          userColor: example.userColor as UserColor,
        });

        let predicted = false;
        if (cand) {
          const outcome = await evaluateCandidateWithEngine(cand, example.rating, engine);
          predicted = outcome.isBrilliant;
        }

        expect(predicted, `${example.id}: ${example.name}`).toBe(example.brilliant);
      }
    } finally {
      engine.terminate();
    }
  }, 60000);
});
