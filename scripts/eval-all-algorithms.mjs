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
  const {
    BRILLIANT_ALGORITHMS,
    collectSharedMoveEvidence,
    evaluateAllBrilliantAlgorithms,
  } = await vite.ssrLoadModule('/src/engine/lab/index.ts');
  const { createLineBasedUciEngine } = await vite.ssrLoadModule('/src/engine/uciEngine.ts');

  const depth = Number(process.env.LAB_DEPTH ?? 14);
  const examplesPath = path.join(repoRoot, 'src', 'data', 'labeledExamples.json');
  const examples = JSON.parse(fs.readFileSync(examplesPath, 'utf8'));
  const engine = createNodeStockfish(createLineBasedUciEngine);

  const stats = new Map();
  for (const algo of BRILLIANT_ALGORITHMS) {
    stats.set(algo.id, { name: algo.shortName, correct: 0, total: 0, fp: 0, missed: 0 });
  }

  try {
    console.log(`Running ${BRILLIANT_ALGORITHMS.length} Brilliant algorithms on ${examples.length} labeled positions (Stockfish 19 Lite, depth ${depth})...\n`);
    for (const ex of examples) {
      const ev = await collectSharedMoveEvidence({
        fenBefore: ex.fen,
        san: ex.san,
        userRating: ex.rating,
        depth,
        engine,
        includeOursFullCheck: true,
      });
      const results = evaluateAllBrilliantAlgorithms(ev);
      const hits = results.filter((r) => r.isBrilliant).map((r) => r.id);
      console.log(`${ex.id} (expected=${ex.brilliant}) -> [${hits.join(', ') || 'none'}]`);

      for (const r of results) {
        const s = stats.get(r.id);
        s.total++;
        if (r.isBrilliant === ex.brilliant) s.correct++;
        else if (r.isBrilliant && !ex.brilliant) s.fp++;
        else s.missed++;
      }
    }
  } finally {
    engine.terminate();
  }

  console.log('\n=== Algorithm Lab Benchmark Leaderboard ===');
  const ranked = [...stats.values()].sort((a, b) => b.correct - a.correct || a.fp - b.fp);
  for (const row of ranked) {
    const pct = ((row.correct / row.total) * 100).toFixed(1);
    console.log(
      `${row.name.padEnd(16)} | ${row.correct}/${row.total} (${pct.padStart(5)}%) | FP: ${row.fp} | Missed: ${row.missed}`
    );
  }
} finally {
  await vite.close();
}
