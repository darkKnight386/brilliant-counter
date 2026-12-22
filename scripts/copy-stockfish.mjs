import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', 'stockfish', 'bin');
const outDir = path.join(rootDir, 'public', 'stockfish');

const files = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
  'stockfish-19-single.js',
  'stockfish-19-single.wasm',
];

fs.mkdirSync(outDir, { recursive: true });
let copiedCount = 0;

for (const file of files) {
  const from = path.join(srcDir, file);
  const to = path.join(outDir, file);
  if (!fs.existsSync(from)) {
    throw new Error(`Missing Stockfish file: ${from}`);
  }
  const srcStat = fs.statSync(from);
  if (fs.existsSync(to) && fs.statSync(to).size === srcStat.size) {
    continue;
  }
  fs.copyFileSync(from, to);
  copiedCount++;
}

const licenseSrc = path.join(rootDir, 'node_modules', 'stockfish', 'Copying.txt');
const licenseDst = path.join(outDir, 'Copying.txt');
if (fs.existsSync(licenseSrc) && !fs.existsSync(licenseDst)) {
  fs.copyFileSync(licenseSrc, licenseDst);
  copiedCount++;
}

console.log(
  copiedCount > 0
    ? `Copied ${copiedCount} Stockfish file(s) to ${outDir}`
    : `Stockfish files already up to date in ${outDir}`
);
