import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawDir = path.join(rootDir, 'data-raw');
const outFile = path.join(rootDir, 'src', 'data', 'openingPositions.json');

export function normalizeEpd(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

const epdSet = new Set();
const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
let lineCount = 0;

for (const file of files) {
  const filePath = path.join(rawDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const pgn = parts[2];
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });
    for (const move of history) {
      epdSet.add(normalizeEpd(move.after));
    }
    lineCount++;
  }
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
const sorted = Array.from(epdSet).sort();
fs.writeFileSync(outFile, JSON.stringify(sorted));
console.log(
  `Processed ${lineCount} opening lines into ${sorted.length} unique opening positions (${(
    fs.statSync(outFile).size / 1024
  ).toFixed(1)} KB)`
);
