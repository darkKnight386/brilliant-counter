import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(repoRoot, 'package.json'));
const viteEntry = pathToFileURL(
  path.join(repoRoot, 'node_modules', 'vite', 'dist', 'node', 'index.js')
).href;

const { createServer } = await import(viteEntry);
const vite = await createServer({
  root: repoRoot,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

function createNodeStockfish(createLineBasedUciEngine) {
  const findEngine = require('stockfish').findEngine;
  const enginePath = findEngine('lite-single');
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'pipe'] });
  let lineHandler = null;
  let buffer = '';

  child.stdout.on('data', (chunk) => {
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

try {
  const { analyzePositionSacrifice } = await vite.ssrLoadModule('/src/engine/sacrificeFilter.ts');
  const { evaluateCandidateWithEngine } = await vite.ssrLoadModule('/src/engine/brilliantEvaluator.ts');
  const { createLineBasedUciEngine } = await vite.ssrLoadModule('/src/engine/uciEngine.ts');

  const examplesPath = path.join(repoRoot, 'src', 'data', 'labeledExamples.json');
  const examples = JSON.parse(fs.readFileSync(examplesPath, 'utf8'));
  const engine = createNodeStockfish(createLineBasedUciEngine);

  const falsePositives = [];
  const missedBrilliants = [];
  let correctCount = 0;

  try {
    for (const ex of examples) {
      process.stdout.write(`Evaluating ${ex.id}... `);
      const cand = analyzePositionSacrifice({
        fenBefore: ex.fen,
        san: ex.san,
        ply: 20,
        moveNumber: 10,
        userColor: ex.userColor,
      });

      let predicted = false;
      let detail = 'rejected at Step 1 (sacrifice filter)';

      if (cand) {
        const outcome = await evaluateCandidateWithEngine(cand, ex.rating, engine);
        predicted = outcome.isBrilliant;
        detail = outcome.isBrilliant
          ? `BRILLIANT (best=${outcome.bestMoveSan}, epLost=${outcome.epLost.toFixed(3)}, line=${outcome.acceptedLineSan.join(' ')})`
          : `rejected at ${outcome.rejectedAt} (epLost=${outcome.epLost.toFixed(3)}, epPlayed=${outcome.epPlayed.toFixed(3)}, line=${outcome.acceptedLineSan.join(' ')})`;
      }

      const match = predicted === ex.brilliant;
      if (match) {
        correctCount++;
        console.log(`[PASS] ${ex.id} -> expected=${ex.brilliant}, got=${predicted} | ${detail}`);
      } else if (predicted && !ex.brilliant) {
        falsePositives.push({ ...ex, detail });
        console.log(`[FALSE POSITIVE] ${ex.id} -> expected=false, got=true | ${detail}`);
      } else {
        missedBrilliants.push({ ...ex, detail });
        console.log(`[MISSED BRILLIANT] ${ex.id} -> expected=true, got=false | ${detail}`);
      }
    }
  } finally {
    engine.terminate();
  }

  console.log('\n=== Labeled Examples Summary ===');
  console.log(`Total: ${examples.length}`);
  console.log(`Correct: ${correctCount}/${examples.length}`);
  console.log(`False positives: ${falsePositives.length}`);
  console.log(`Missed brilliants: ${missedBrilliants.length}`);

  if (falsePositives.length > 0 || missedBrilliants.length > 0) {
    process.exitCode = 1;
  }
} finally {
  await vite.close();
}
