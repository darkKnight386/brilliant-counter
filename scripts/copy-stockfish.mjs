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
];

fs.mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const from = path.join(srcDir, file);
  const to = path.join(outDir, file);
  if (!fs.existsSync(from)) {
    throw new Error(`Missing Stockfish file: ${from}`);
  }
  fs.copyFileSync(from, to);
}

const licenseSrc = path.join(rootDir, 'node_modules', 'stockfish', 'Copying.txt');
if (fs.existsSync(licenseSrc)) {
  fs.copyFileSync(licenseSrc, path.join(outDir, 'Copying.txt'));
}

console.log(`Copied Stockfish lite-single files to ${outDir}`);
