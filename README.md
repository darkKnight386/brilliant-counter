# Brilliant Counter (!!)

Analyze any Chess.com player's games directly in your browser to find **brilliant (`!!`) moves**, inspect **Player Details & phase accuracy**, and benchmark **10 brilliant detectors, 8 accuracy formulas, and 5 move-grading schemes** side-by-side — with no backend, no login, and no API keys.

**Live site:** [darkknight386.github.io/brilliant-counter](https://darkknight386.github.io/brilliant-counter/)

---

## Features

- **Brilliant Move Scanner (`Analyze` / `Brilliant Moves`)**
  - Pulls profiles, stats, and monthly game archives from the Chess.com Published-Data API with automatic `429` retry/backoff.
  - **2-step detection pipeline (`v3.1.0`)** tuned in [`src/config/brilliantConfig.ts`](src/config/brilliantConfig.ts):
    1. **Step 1 — Sacrifice Filter (Web Worker):** Static Exchange Evaluation (SEE) across all minor and major pieces (`net ≥ 2` pawns), rejecting equal trades, pawn-only sacs, forced single moves, opening theory (`lichess-org/chess-openings`), already-trapped pieces, and passive already-hanging pieces (using pseudo-legal SEE when in check and allowing active check/capture indirect sacrifices when not in check).
    2. **Step 2 — Stockfish 19 WASM Verification (Worker Pool):** `MultiPV 2` fast screen (`depth 10`, `EP loss ≤ 0.15`), confirmation pass (`depth 18`, `EP loss ≤ 0.02`, `EP after ≥ 0.45`, `alt EP < 0.92`), and a `depth 14` follow-up real-sacrifice check (`2` user moves, non-pawn piece balance).
  - Interactive gallery, step-through board replay modal, monthly/time-control charts, and downloadable PNG share card.
- **Stockfish 19 Engine Selector**
  - Switch between **Stockfish 19 Lite (`~1.8 MB`, recommended)** for fast loading and **Stockfish 19 Normal (`~95 MB`, full NNUE)**, cached under separate keys so evaluations never mix.
- **Player Details (`#/details`)**
  - Direct lookup without needing a brilliant scan: Rapid/Blitz/Bullet/Daily ratings & peaks, W/L/D splits (overall, color, time control, game phase), top openings, streaks, best win, activity patterns, and on-demand **Stockfish Opening / Middlegame / Endgame accuracy** (`src/engine/accuracyFormula.ts`).
- **Algorithm Lab (`#/lab`)**
  - Experimental side-by-side testbed that leaves production defaults untouched:
    - **10 Brilliant detectors** (including `Ours v3.1`, verbatim lazy-loaded `Mute Exchange v8`, `WhatIsThisPosition`, `WintrChess`, `wintrchess-lib`, `Freechess`, `Wazir`, `Chess-Analyzer- V2`, `En Croissant`, and `Chesskit`).
    - **8 Accuracy (`CAPS2`) formulas** and **5 move-classification schemes** (including `Great !`, `Miss`, and a heuristic `Tricky !?`).
    - Built-in preset testing (13 labeled positions) and custom `FEN`/`SAN` or `PGN` analysis.
- **Local-First Caching & Privacy**
  - Everything runs locally in your browser. Results, player stats, phase accuracies, and paused scan checkpoints are stored in **IndexedDB** (`brilliant-counter-db` v3) on your device.

---

## Quick Start

Requires **Node.js 22+** (CI builds with Node 24).

```bash
git clone https://github.com/darkKnight386/brilliant-counter.git
cd brilliant-counter
npm install
npm run dev
```

Open `http://localhost:5173/brilliant-counter/` in your browser.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Copy Stockfish assets if missing and start the Vite dev server |
| `npm test` | Run Vitest unit & real Stockfish 19 WASM integration tests |
| `npm run typecheck` | Run strict `tsc --noEmit` |
| `npm run build` | Copy Stockfish assets, typecheck, and build into `dist/` |
| `npm run preview` | Preview the production build locally under `/brilliant-counter/` |
| `npm run eval:examples` | Evaluate production detector on `src/data/labeledExamples.json` |
| `npm run eval:lab` | Benchmark all 10 Algorithm Lab detectors on `src/data/labeledExamples.json` |
| `npm run build:openings` | Regenerate `src/data/openingPositions.json` from `data-raw/` |

---

## Project Layout

```text
src/
  api/          Chess.com Published-Data API client
  cache/        IndexedDB v3 cache & resumable scan checkpoints
  components/   React UI (Home, Progress, Results, Details, Algorithm Lab, Replay Modal)
  config/       Algorithm thresholds & Stockfish variant metadata
  data/         Opening theory positions & labeled benchmark examples
  engine/       SEE filter, evaluator, real-sacrifice check, phase accuracy, stats
  engine/lab/   10 Brilliant, 8 Accuracy, and 5 Classification test models
  workers/      Sacrifice Web Worker & Stockfish WASM worker pool
scripts/        Asset copy, opening builder, and CLI benchmark scripts
public/         Stockfish 19 WASM files & GPL-3.0 Copying.txt
```

---

## Deployment

Pushes to `main` automatically trigger `.github/workflows/deploy.yml`, which runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/` to GitHub Pages.

To host a fork, enable **Settings → Pages → Build and deployment → Source: GitHub Actions** and update `base` in `vite.config.ts` if your repository name differs.

---

## Contributing & Architecture Notes

See [`context.md`](context.md) for detailed architecture notes, cache schemas, benchmark history, and testing details.

---

## License & Credits

- **License:** Distributed under the **[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)**.
- **Third-Party Notices:** See **[`THIRD_PARTY.md`](THIRD_PARTY.md)** for full provenance, pinned commits, and licenses of every upstream model and dependency.
- **Engine:** [Stockfish](https://github.com/official-stockfish/Stockfish) via [stockfish.js](https://github.com/nmrugg/stockfish.js) (`GPL-3.0`, full text bundled at `public/stockfish/Copying.txt`).
- **Opening data:** [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (`CC0`).
- *Not affiliated with Chess.com. Classifications and accuracy scores are local estimates and may differ from Chess.com Game Review.*
