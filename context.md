# Brilliant Counter — Codebase Context

Comprehensive reference for developers and AI agents working on **Brilliant Counter (`!!`)**. Everything below reflects the exact implementation at algorithm version **`3.1.0`** (commit `6e804cc`).

---

## 1. Overview & Deployment

- **Purpose**: 100% client-side web app that analyzes any Chess.com player's recent or full game archive directly in the browser to find **brilliant (`!!`) moves** — zero backend, zero login, zero API keys.
- **Tech Stack**: React 19 (`^19.3.1`), TypeScript 6 (`^6.0.2`), Vite (`vite.config.ts`), Tailwind CSS v4 (`@tailwindcss/vite`), `chess.js` (`^1.4.0`), `react-chessboard` (`^5.12.4`), `idb` (`^8.0.4`), `lucide-react` (`^1.47.0`), `stockfish` (`^19.0.2` WASM via `stockfish.js`), Vitest (`^4.1.4`).
- **Hosting**: GitHub Pages at `https://darkknight386.github.io/brilliant-counter/`.
  - `vite.config.ts` sets `base: '/brilliant-counter/'` and `worker: { format: 'es' }`.
  - Routing uses URL hashes (`#/`, `#/analyze`, `#/results`) so reloads work under the GitHub Pages subpath.
  - Uses single-threaded lite Stockfish (`stockfish-19-lite-single.{js,wasm}`), avoiding `SharedArrayBuffer` and COOP/COEP header requirements.

---

## 2. Quick Start & Scripts

From `package.json`:

| Command | Action |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Start Vite dev server at `http://localhost:5173/brilliant-counter/` |
| `npm run typecheck` | Run `tsc --noEmit` (strict mode; `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`) |
| `npm run build` | `tsc --noEmit && vite build` → outputs `dist/` |
| `npm run preview` | Preview production `dist/` under `/brilliant-counter/` |
| `npm test` | Run `vitest run` (unit tests + jsdom UI tests + real Stockfish integration & benchmark tests) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run copy:stockfish` | Copy `stockfish-19-lite-single.{js,wasm}` and `Copying.txt` from `node_modules/stockfish` to `public/stockfish/` |
| `npm run build:openings` | Rebuild `src/data/openingPositions.json` from `data-raw/{a..e}.tsv` |
| `npm run eval:examples` | Run all examples in `src/data/labeledExamples.json` via Vite SSR + Node Stockfish; reports accuracy/FP/missed and exits `1` on any mismatch |

---

## 3. Repository Structure

```text
.
├── .github/workflows/deploy.yml   # CI: Node 24, npm ci, npm test, npm run build, deploy dist/ to GitHub Pages
├── .gitignore                     # Ignores node_modules/, dist/, dist-ssr/, *.local, .DS_Store, Thumbs.db, coverage/, .env*
├── index.html                     # Dark-mode root, Google Fonts (Inter, JetBrains Mono, Space Grotesk)
├── package.json / package-lock.json
├── tsconfig.json                  # ES2022, strict, lib includes WebWorker; include: ["src"]
├── tsconfig.node.json             # Strict config for vite.config.ts
├── vite.config.ts                 # base: '/brilliant-counter/', React + Tailwind v4, worker format: 'es'
├── vitest.config.ts               # node env, globals: true, 120s testTimeout, 30s hookTimeout, fileParallelism: false
├── README.md                      # User-facing overview & beginner deploy guide (note minor outdated copy in §11)
├── data-raw/
│   └── a.tsv .. e.tsv             # lichess-org/chess-openings TSVs (3,865 opening lines total)
├── public/stockfish/
│   ├── Copying.txt                # GPL-3.0 license text (linked from Footer.tsx)
│   ├── stockfish-19-lite-single.js    # Stockfish.js 19 (28 KB, GPLv3, net nn-61e7af4bb97d)
│   └── stockfish-19-lite-single.wasm  # 1.8 MB WASM binary
├── scripts/
│   ├── build-openings.mjs         # Parses data-raw/{a..e}.tsv → sorted unique EPDs JSON
│   ├── copy-stockfish.mjs         # Copies Stockfish lite-single artifacts + license into public/stockfish/
│   └── eval-labeled-examples.mjs  # Standalone benchmark runner over src/data/labeledExamples.json
└── src/
    ├── main.tsx                   # React StrictMode entry mounting <App />
    ├── index.css                  # Tailwind v4 @import, @theme fonts, dark radial background, pop/ring animations
    ├── App.tsx                    # Hash router, top navbar, startup IndexedDB restore, scan orchestration
    ├── config/
    │   └── brilliantConfig.ts     # All tunable thresholds + ALGORITHM_VERSION ('3.1.0')
    ├── types/
    │   └── chess.ts               # Core domain interfaces (FetchedGame, SacrificeCandidate, BrilliantMove, etc.)
    ├── api/
    │   ├── chessCom.ts            # Chess.com Published Data API client with sequential fetch & 429 backoff
    │   └── __tests__/chessCom.test.ts
    ├── cache/
    │   ├── brilliantCache.ts      # IndexedDB wrapper ('brilliant-counter-db', v2)
    │   └── __tests__/brilliantCache.test.ts
    ├── data/
    │   ├── openingPositions.json  # 7,982 unique EPDs (491 KB), CC0 from lichess-org/chess-openings
    │   └── labeledExamples.json   # 13 labeled positions (3 'chesscom' ground-truth, 10 'assumed')
    ├── engine/
    │   ├── openingBook.ts         # EPD normalizer + O(1) Set lookup against openingPositions.json
    │   ├── sacrificeFilter.ts     # Step 1: recursive SEE, hanging/trapped checks, theory & forced-move filtering
    │   ├── uciParser.ts           # UCI info line parser, EP logistic conversion, user-POV scoring, rule checks
    │   ├── uciEngine.ts           # Line-based UCI adapter (serialized queue, handshake, MultiPV caching, abort)
    │   ├── realSacrificeCheck.ts  # Step 2b: opponent-accepts-sacrifice line check (non-pawn material recovery)
    │   ├── brilliantEvaluator.ts  # Orchestrates depth-10 fast pass → depth-18 confirm pass → real-sacrifice check
    │   ├── analysisRunner.ts      # Queue runner with cache lookup, concurrency, pause/resume/cancel, summary builder
    │   └── __tests__/
    │       ├── sacrificeFilter.test.ts
    │       ├── engineCheck.test.ts
    │       ├── labeledExamples.test.ts
    │       └── analysisRunner.test.ts
    ├── workers/
    │   ├── sacrificeWorker.ts     # Module Web Worker executing findSacrificeCandidatesFromPgn
    │   ├── sacrificeRunner.ts     # Promise-based SacrificeWorkerClient wrapper
    │   └── stockfishPool.ts       # Browser Stockfish worker pool (size = min(4, max(1, cores - 1)))
    ├── utils/
    │   ├── formatters.ts          # Eval, accepted-line SAN numbering, durations, dates, pieces, time classes
    │   └── shareCard.ts           # 1200×630 HTML5 Canvas PNG share card generator & downloader
    └── components/
        ├── HomePage.tsx           # Username input, limit (50/200/all), time control filter, errors, saved-results link
        ├── ProgressPage.tsx       # Fetching/analyzing status, animated !! counter, progress/ETA, pause/resume/cancel, live feed
        ├── ResultsPage.tsx        # Hero stats, ChartsSection, gallery cards with "Why brilliant?" panel, replay trigger
        ├── ChartsSection.tsx      # CSS bar charts: Brilliants by Month & Brilliants by Time Control
        ├── ChessMiniBoard.tsx     # react-chessboard wrapper with teal highlights and !! corner badge
        ├── GameReplayModal.tsx    # Full PGN step-through modal with keyboard nav, flip, jump to !!, move list
        ├── Footer.tsx             # Disclaimer + Stockfish GPL-3.0 / Copying.txt + opening book attribution
        └── __tests__/App.test.tsx # jsdom tests for HomePage, Footer, ResultsPage, GameReplayModal, formatAcceptedLine
```

---

## 4. Architecture & Data Flow

```mermaid
flowchart TD
    UI["App.tsx (Hash Router: #/, #/analyze, #/results)"]
    API["src/api/chessCom.ts (Sequential Newest-First Fetch)"]
    IDB["src/cache/brilliantCache.ts (IndexedDB v2)"]
    Runner["src/engine/analysisRunner.ts (AnalysisRunner)"]
    S1["SacrificeWorkerClient → sacrificeWorker.ts"]
    Filter["sacrificeFilter.ts (SEE + openingBook.ts)"]
    Pool["StockfishPool (1..4 WASM Workers)"]
    Eval["brilliantEvaluator.ts"]
    Fast["Depth 10 MultiPV 2 (Fast Pass)"]
    Confirm["Depth 18 MultiPV 2 (Confirm Pass)"]
    Real["realSacrificeCheck.ts (Depth 14 Accepted Line)"]
    Results["ResultsPage + ChartsSection + GameReplayModal + shareCard.ts"]

    UI --> API
    API --> UI
    UI --> Runner
    Runner <--> IDB
    Runner --> S1 --> Filter
    Filter -->|"SacrificeCandidate[]"| Runner
    Runner --> Pool --> Eval
    Eval --> Fast -->|"pass"| Confirm -->|"pass"| Real
    Real -->|"BrilliantMove"| Runner
    Runner -->|"AnalysisSummary"| IDB
    Runner --> Results
```

### Execution Lifecycle
1. User submits username, game limit (`50 | 200 | 'all'`), and time control (`'all' | 'bullet' | 'blitz' | 'rapid' | 'daily'`) on `HomePage`.
2. `App.tsx` validates username via `normalizeUsername()`, switches to `#/analyze` (`phase: 'fetching'`), calls `fetchPlayerProfile()`, then `fetchPlayerGames()` sequentially month-by-month (newest first), stopping once `limit` matching games are gathered.
3. `executeAnalysisJob()` instantiates `AnalysisRunner`, saves the active session (`activeJobs` store, including the full `games[]` array), and batch-loads cached results from `analyzedGames`.
4. Cached games immediately populate `completedRecords` and replay their `brilliants` via `onBrilliantFound`.
5. Pending games run through up to `concurrency` async worker loops (`workerLoops = clamp(1, concurrency, pendingGames.length)`):
   - **Step 1**: `SacrificeWorkerClient.analyzeGame(pgn, userColor)` runs inside a single module Web Worker.
   - **Step 2**: If candidates exist, `Promise.all(candidates.map(...))` dispatches all candidates to `StockfishPool`, which bounds real WASM concurrency to `pool.size` workers.
   - After all candidates in a game finish, `onBrilliantFound` fires for confirmed brilliants, the `AnalyzedGameRecord` is persisted to IndexedDB, `activeJobs.elapsedMsBeforePause` is updated, and progress is emitted.
6. On completion: `clearActiveJob()`, workers are terminated, `buildSummary()` produces `AnalysisSummary` (brilliants sorted newest game first, then `ply` ascending), `saveLastSummary()` saves it under key `'latest'`, and `App.tsx` navigates to `#/results`.

---

## 5. Brilliant Move Detection Algorithm (`v3.1.0`)

All constants live in `src/config/brilliantConfig.ts` (`BRILLIANT_CONFIG`). **Always bump `ALGORITHM_VERSION` when changing detection logic or thresholds** so cached IndexedDB entries are invalidated automatically.

### Tunable Constants (`BRILLIANT_CONFIG`)

| Constant | Value | Role |
|---|---|---|
| `ALGORITHM_VERSION` | `'3.1.0'` | Prefix in IndexedDB cache keys |
| `PIECE_VALUES` | `{ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }` | Material values for SEE and piece balance |
| `MIN_NET_SACRIFICE` | `2` | Min pawn-unit net loss (`lossAfter - capturedValue`) in Step 1 |
| `TRAPPED_BEFORE_THRESHOLD` | `2` | Pre-existing SEE loss marking a piece already trapped/hanging |
| `MULTIPV` | `2` | MultiPV count on `fenBefore` |
| `FAST_DEPTH` | `10` | Screening search depth |
| `FAST_PASS_MAX_EP_LOSS` | `0.15` | Max EP loss allowed at depth 10 (wide so deep sacrifices survive) |
| `FAST_PASS_MIN_EP_MARGIN` | `0.1` | Fast pass min EP = `0.45 - 0.1 = 0.35` |
| `FAST_PASS_MAX_ALT_MARGIN` | `0.04` | Fast pass max alt EP = `min(0.99, 0.92 + 0.04) = 0.96` |
| `CONFIRM_DEPTH` | `18` | Confirmation search depth |
| `EXPECTED_POINTS_COEFF` | `0.00368208` | Logistic scale (Lichess/Chess.com formula) |
| `MAX_EP_LOSS` | `0.02` | Strict max EP loss vs best move (all ratings) |
| `MIN_EP_AFTER_MOVE` | `0.45` | User must not be losing after playing the move |
| `MAX_BEST_ALT_EP` | `0.92` | Best alternative must not already be completely winning |
| `ENABLE_REAL_SACRIFICE_CHECK` | `true` | Toggle Step 2b follow-up verification |
| `REAL_SACRIFICE_DEPTH` | `14` | Depth for searching opponent's best capture on offered square |
| `REAL_SACRIFICE_LOOKAHEAD_USER_MOVES` | `2` | User replies inspected after acceptance |
| `MAX_ENGINE_WORKERS` | `4` | Upper cap on Stockfish Web Workers |
| `API_RETRY_BASE_DELAY_MS` | `1500` | Base exponential backoff delay on HTTP `429` |
| `API_MAX_RETRIES` | `4` | Max retry attempts on HTTP `429` |

### Step 1: Fast Sacrifice Filter (`src/engine/sacrificeFilter.ts`)
Evaluates each move by `userColor`:
1. Reject if `chessBefore.turn() !== userColor` or `legalMoves.length <= 1` (forced move).
2. Play move; reject if `normalizeEpd(fenAfter)` (first 4 space-separated FEN fields) is in `openingPositions.json`.
3. Inspect **every** non-pawn piece (`n`, `b`, `r`, `q`) belonging to `userColor` on `fenAfter` that is attacked by the opponent — not only the moved piece. This catches indirect sacrifices (e.g., leaving a queen hanging on `d1` in Legal's Trap).
4. Compute recursive Static Exchange Evaluation (`seeOnSquare`):
   - Considers only least-valuable attackers at each step (`p:1, n:3, b:3, r:5, q:9, k:100`), only queen promotion on pawn-capture promotions, and allows either side to stop (`bestGain = 0`).
   - If `cell.square === move.to && move.promotion`, subtracts `promoGain = value(promotion) - 1` from `lossAfter`.
   - Computes `netSacrifice = lossAfter - capturedValue`; keeps only if `>= 2`.
5. Filter out already-lost pieces:
   - **Moved piece** (`cell.square === move.to`): `isPieceAlreadyTrappedAndLost()` flips side-to-move on `fenBefore` (clearing en-passant; returns `0` if user is currently in check). If `lossBefore >= 2`, rejects unless the piece had a retreat square with `escapeLoss - capVal < 2` or another legal move could safely defend `fromSq` (`lossAfterDefense < 2` without hanging another non-pawn piece for `>= 2`).
   - **Other piece** (`cell.square !== move.to`): rejects if `lossBefore >= lossAfter && lossBefore >= 2`.
6. Sorts `offeredPieces` by `netSacrifice` descending, tie-breaking with `square === move.to` first. Returns `SacrificeCandidate` with all `offeredPieces` preserved for Step 2b.

### Step 2a: Two-Pass Stockfish MultiPV Verification (`src/engine/brilliantEvaluator.ts`, `src/engine/uciParser.ts`)
- Calls `engine.newGame()` before each candidate (`ucinewgame` + `isready`).
- Runs `FAST_DEPTH` (10) with `fastPassTolerance: true`; if it passes, runs `CONFIRM_DEPTH` (18) with `fastPassTolerance: false`.
- **Same-depth fair comparison**:
  - Analyzes `fenBefore` with `MultiPV = 2`.
  - If `candidate.lan === pv1Move`: `epBest = ep1`, `epPlayed = ep1`, `epBestAlternative = ep2`.
  - If `candidate.lan === pv2Move`: `epBest = ep1`, `epPlayed = ep2`, `epBestAlternative = ep1`.
  - Otherwise: runs a separate depth-matched search from `fenBefore` with `searchmoves [candidate.lan]` and `MultiPV = 1`; sets `epBest = Math.max(ep1, epPlayed)` and `epBestAlternative = ep1`.
- **Expected Points Conversion** (`uciParser.ts`):
  - `cp` → `1 / (1 + Math.exp(-0.00368208 * userCp))` (sign-flipped when `sideToMove !== userColor`).
  - `mate` → `1` if user wins, `0` if user loses (`mate === 0` returns `0` if `sideToMove === userColor`, else `1`).
- **Rule Check**: passes iff `epLost <= maxEpLossAllowed`, `epPlayed >= minEpAfter`, and `epBestAlternative < maxBestAlt`.
- **Missing Score Handling**: `analyzePositionWithRetry()` retries once after `engine.newGame()`. If `lines[0]?.score` is still absent, it throws `MissingEngineScoreError` (never silently defaults to `0`).

### Step 2b: Real Sacrifice Check (`src/engine/realSacrificeCheck.ts`)
Tests each piece in `candidate.offeredPieces` in order; passes as soon as **at least one** hanging piece is verified as a real sacrifice:
1. Computes `baselinePieceBalance` on `fenBefore` counting **only `n, b, r, q`** (pawns are excluded so winning pawns back never counts as recovering a piece).
2. Finds legal captures targeting `offered.square` on `fenAfter`. Runs depth-14 `searchmoves` (retries once on missing score, else throws `MissingEngineScoreError`).
3. If `line.score` is `mate <= 0` (opponent-to-move on `fenAfter`), immediately returns `{ isRealSacrifice: true, isForcedMate: true }`.
4. Plays opponent's capture (ply 1; checks for mate), then up to `2` user moves (extending PV at depth `min(12, 14)` if queue runs empty):
   - Any checkmate delivered by the user → `{ isRealSacrifice: true, isForcedMate: true }`.
   - **Quiet-first-reply rule**: if the user's **1st** reply after acceptance is NOT a capture (e.g., check, deflection, pin like `37...Bd4+`), immediately accepts as a real sacrifice (`isRealSacrifice: true`).
   - If the user's 1st reply IS a capture: plays opponent's reply; if not continuing a capture exchange on `userMove.to` and `pieceBalance >= baselinePieceBalance`, rejects as a trade (`isRealSacrifice: false`).
   - On the user's 2nd move: plays out any continuing captures on `userMove.to` (checking for mate); if final `pieceBalance >= baselinePieceBalance`, rejects as a trade.
5. Collects up to 6 SAN moves into `acceptedLineSan` for UI display (`"If accepted: ..."`).

### UCI Transport Wrapper (`src/engine/uciEngine.ts`)
- `createLineBasedUciEngine(transport)` is environment-agnostic (used by browser Web Workers in `stockfishPool.ts` AND Node `child_process.spawn` in tests/scripts).
- Performs `uci` → `uciok` and `isready` → `readyok` handshake (20s timeout).
- Serializes commands via an internal promise queue (`runExclusive`), caches `currentMultiPv` to skip redundant `setoption`, keeps highest-depth info per `multiPv` (preferring exact scores over `lowerbound`/`upperbound` at equal depth), sends `stop` on `AbortSignal`, and fails active calls with `EngineLoadError` on worker errors or `info string CRITICAL ERROR:`.

---

## 6. Data Sources, Assets & Scripts

- **Opening Book**: `data-raw/a.tsv` (823), `b.tsv` (781), `c.tsv` (1,250), `d.tsv` (644), `e.tsv` (367) = **3,865 lines** → `scripts/build-openings.mjs` outputs `src/data/openingPositions.json` (**7,982 unique EPDs**, 491 KB). Imported statically and loaded into a `Set<string>` in `openingBook.ts`.
- **Stockfish WASM**: `public/stockfish/stockfish-19-lite-single.js` (28 KB) + `.wasm` (1.8 MB) + `Copying.txt` (GPL-3.0). Loaded via `${scriptUrl}#${encodeURIComponent(wasmUrl)}` in `stockfishPool.ts` so `stockfish.js` resolves the WASM binary from the URL hash.
- **Labeled Benchmark Dataset** (`src/data/labeledExamples.json`): 13 positions:
  - **3 `"chesscom"`** (confirmed only "Good" in Chess.com Game Review): `qb5-approx-not-brilliant`, `qxb5-trade-under-1200`, `qxb5-trade-1500`.
  - **10 `"assumed"`**: Legal's Trap (White & mirrored Black), Greek Gift `10.Bxh7+`, Scholar's blunder `3.Qxf7+`, Ruy Lopez Exchange `4.Bxc6`, and 5 Hikaru positions (`Qe5` mate, `Bxf7+` for pawns, `Rxc5` deflection/pin, `Qc6` suboptimal `epLost`, `Bxe5` direct fork trade).

---

## 7. External API & Persistence

### Chess.com Published Data API (`src/api/chessCom.ts`)
- Base URL: `https://api.chess.com/pub`
- Username rules: `trim().toLowerCase()`, must match `/^[a-z0-9_-]+$/`.
- Endpoints: `/player/{username}`, `/player/{username}/games/archives`, and each monthly archive URL.
- **Strict sequential fetching**: archives fetched one at a time, newest-first; games within each month sorted by `end_time` descending; stops immediately when `limit` matching games are collected.
- **Filtering**: keeps only `rules === 'chess'`, non-empty PGNs containing at least one move token (`pgnHasMoves()` strips tags, `{comments}`, `$NAGs`, and nested `(variations)`), `time_class` in `bullet | blitz | rapid | daily`, and deduplicates by `url`.
- **Outcome resolution**: checks `win`, then opponent `win`, then `DRAW_RESULTS` (`agreed`, `repetition`, `stalemate`, `insufficient`, `50move`, `timevsinsufficient`), fallback loss if `userResult` is truthy else draw.
- **Rate limiting**: HTTP `429` retries up to `4` times using numeric `Retry-After` (seconds) or exponential backoff `1500 * 2^attempt` ms.
- Error codes (`ChessComApiError`): `USER_NOT_FOUND`, `NO_GAMES`, `NO_MATCHING_GAMES`, `RATE_LIMITED`, `NETWORK_ERROR`, `INVALID_INPUT`.

### IndexedDB (`src/cache/brilliantCache.ts`)
- Database: `brilliant-counter-db`, version `2` (via `idb`).
- Object stores:
  - `analyzedGames` (keyPath: `cacheKey`, index `'by-user-version'` on `['username', 'algorithmVersion']`).
    - Key format: `${algorithmVersion}::${username.trim().toLowerCase()}::${gameUrl}` (prevents collisions between opposing players on the same game and auto-invalidates on version bump).
  - `activeJobs` (keyPath: `jobId`, singleton `'active-scan'`). Stores `SavedJobSession` including the full `games: FetchedGame[]` array, status (`'running' | 'paused'`), `startedAt`, `elapsedMsBeforePause`, and `updatedAt`. Updated on start, pause, resume, and after every completed game. Cleared on completion, cancel, or fatal error.
  - `summaries` (keyPath: `id`, singleton `'latest'`). Stores the last completed `AnalysisSummary` so `#/results` survives refreshes and HomePage offers "View last completed results →".

---

## 8. UI Views, Routing & Components

- **`App.tsx`**: Manages `#/`, `#/analyze`, `#/results`, navbar (with `Last Results (<username>)` shortcut when not on home), and boot-time IndexedDB restore via `bootedRef` (auto-resumes `activeJobs` if present; redirects stale `#/results` or `#/analyze` to `#/`).
- **`HomePage.tsx`**: Username input, limit buttons (`50`, `200`, `'all'`), time control pills (`all`, `bullet`, `blitz`, `rapid`, `daily`), inline alert banner, saved-results link, 3 feature cards.
- **`ProgressPage.tsx`**: Player header (avatar/initials/title), status pill, animated brilliant counter (`animate-brilliant-pop` + `animate-brilliant-ring`), progress bar + cached count + ETA + elapsed time, Pause/Resume/Cancel buttons, and latest 6 live discoveries feed.
- **`ResultsPage.tsx`**: Top bar (`New Analysis`, `Share PNG Card`), hero card (total `!!`, per 100 games, most in 1 game with trophy at `>= 2`, favorite sacrifice glyph/name), `ChartsSection`, empty state or responsive gallery grid with **"Why brilliant?"** panel (`Sacrifice`, `Best`, `EP lost`, `Eval`, `If accepted`, optional `Forced Mate` badge) and external Chess.com link.
- **`ChartsSection.tsx`**: Pure CSS/Tailwind bar charts (`Brilliants by Month` chronological scroll area, `Brilliants by Time Control` with `/100g` rate).
- **`ChessMiniBoard.tsx`**: Read-only `react-chessboard` (`allowDragging: false`, `allowDrawingArrows: false`, `showAnimations: false`), slate/blue board colors (`#2d3b4e` / `#9fb0c7`), teal `from`/`to` square highlights, and optional floating `!!` badge on `toSquare`.
- **`GameReplayModal.tsx`**: Parses `move.pgn` with `chess.js`; opens at `move.ply` oriented to `move.userColor`; supports `Escape`, `ArrowLeft`, `ArrowRight`, `Home`, `End`, first/prev/next/last, `Jump to !!`, `Flip`, clickable move list highlighting all brilliants in the same game, and `Why brilliant?` sidebar.
- **`shareCard.ts`**: Renders a `1200×630` Canvas card and triggers download as `brilliant-counter-${summary.username}.png`.
- **`Footer.tsx`**: Non-affiliation disclaimer + links to Stockfish, `stockfish.js`, GPL-3.0, `${BASE_URL}stockfish/Copying.txt`, and `lichess-org/chess-openings`.

---

## 9. Testing & CI/CD

### Test Suites (`vitest.config.ts`)
- Global `environment: 'node'`, `fileParallelism: false`, `testTimeout: 120000`, `hookTimeout: 30000` (required because multiple engine test files spawn real Stockfish processes via `require('stockfish').findEngine('lite-single')`).
- `src/api/__tests__/chessCom.test.ts`: username normalization, `pgnHasMoves`, profile fetch/404/network error, sequential newest-first archive fetch + early stop, `429` backoff/exhaustion, filtering & outcomes, `NO_GAMES` / `NO_MATCHING_GAMES`.
- `src/cache/__tests__/brilliantCache.test.ts`: uses `fake-indexeddb/auto`; cache key isolation by player & version, batch lookups, active job persist/clear.
- `src/engine/__tests__/sacrificeFilter.test.ts`: Legal's Trap indirect sac, equal trades, `Qxf7+` candidacy, pawn-only rejection, forced single legal move, already-hanging/trapped pieces, counter-sacrifice with safe retreat, opening theory (Halloween & Muzio Gambits), color filtering, Chess.com clock annotations.
- `src/engine/__tests__/engineCheck.test.ts`: EP math, White/Black POV cp & mate conversions, UCI info parser, strict `0.02` EP loss across ratings, fast-pass `0.15` tolerance, retry & `MissingEngineScoreError` handling, plus real Stockfish end-to-end checks (`Qxf7+`, `Qb5`/`Qxb5`, Legal's Trap W & B, Greek Gift `Bxh7+`, `Bxf7+`, `Rxc5`, `Rxg5+`).
- `src/engine/__tests__/labeledExamples.test.ts`: runs all 13 `labeledExamples.json` cases against real Node Stockfish.
- `src/engine/__tests__/analysisRunner.test.ts`: cache skipping, live brilliant callback, pause/resume same runner, and simulated tab-close recovery via fresh runner + IndexedDB.
- `src/components/__tests__/App.test.tsx`: uses `// @vitest-environment jsdom`; tests `HomePage` + `Footer`, `ResultsPage` (empty & populated with `Why brilliant?`), opening `GameReplayModal`, and `formatAcceptedLine`.

### GitHub Actions (`.github/workflows/deploy.yml`)
- Triggers on `push` to `main` and `workflow_dispatch`; concurrency group `pages` (`cancel-in-progress: false`).
- `build` job (`ubuntu-latest`, Node 24): `npm ci` → `npm test` → `npm run build` → `upload-pages-artifact` (`./dist`).
- `deploy` job: `actions/deploy-pages@v4` to `github-pages` environment.

---

## 10. Algorithm Version History (from Git Log)

- **`c97a3f2` (v1.0.0)**: Initial app — SEE filter, depth-10 / depth-16 Stockfish verification, rating-adjusted EP loss (`0.02` standard, `0.04` for `< 1200`), IndexedDB cache, UI & GitHub Pages workflow.
- **`e969b49`**: Sync `package-lock.json` for CI.
- **`3f38554` (v2.0.0)**: Bumped `CONFIRM_DEPTH` `16 → 18`; removed `< 1200` loosened threshold (strict `MAX_EP_LOSS = 0.02` for all ratings); added `realSacrificeCheck.ts`, `labeledExamples.json`, `eval-labeled-examples.mjs`, `labeledExamples.test.ts`, and `"Why brilliant?"` panel in `ResultsPage` / `GameReplayModal`.
- **`6e804cc` (v3.1.0)**: Changed `realSacrificeCheck` to track **non-pawn piece balance only** and apply the **quiet-first-reply rule**; replaced `FAST_PASS_EP_LOSS_MARGIN` (`0.04`) with `FAST_PASS_MAX_EP_LOSS` (`0.15`) so deep sacrifices aren't pruned at depth 10; added retry + `MissingEngineScoreError` instead of swallowing missing scores.

---

## 11. Known Discrepancies, Gotchas & Gaps

- **Outdated docs/UI copy (code is authoritative)**:
  - `README.md` (line 15) and `src/components/HomePage.tsx` (line 210) still say **"depth-16"**; actual `CONFIRM_DEPTH` is **`18`**.
  - `README.md` (line 15) still claims **"rating-adjusted tolerances (`< 1200`)"**; actual code enforces strict `0.02` for all ratings. `userRating` remains as an unused optional parameter in `runEvaluationPass` and `evaluateBrilliantRules`.
  - `package.json` `"version"` is `"1.0.0"`, independent of `BRILLIANT_CONFIG.ALGORITHM_VERSION` (`"3.1.0"`).
  - `README.md` still contains initial Windows PowerShell repo-creation/setup instructions.
- **ETA overestimate on resumed scans**: In `analysisRunner.ts`, `etaMs` divides cumulative `elapsedMs` (including `initialElapsedMs` loaded from IndexedDB) by `newlyFinishedCount` (current session only), so ETA starts inflated after resuming a paused/reopened tab.
- **Worker error recovery**: `StockfishPool.init()` probes only `this.idle[0]` at depth 1 and does not replace a worker that crashes mid-analysis.
- **Defense hang check nuance**: In `sacrificeFilter.ts` (`isPieceAlreadyTrappedAndLost`, line 131), checking whether a defending move hangs another piece compares `seeOnSquare(chessBefore, cell.square) - capVal >= MIN_NET_SACRIFICE` without subtracting any pre-existing `lossBefore` on that other square.
- **Unused/minor UI details**:
  - `ChessMiniBoard.tsx` declares an unused optional `interactive?: boolean` prop.
  - `GameReplayModal.tsx` computes a local `evalLabel` fallback (formats mate as `M2` instead of `+M2` like `formatEvalSummary`), shown only when `acceptedLineSan` is empty.
- **Retry-After parsing**: `chessCom.ts` handles numeric-seconds `Retry-After` headers; HTTP-date values fall back to exponential backoff.
- **Test coverage gaps**: No direct tests for `App.tsx`, `ProgressPage.tsx`, `ChartsSection.tsx` standalone, `shareCard.ts`, `sacrificeRunner.ts`, `sacrificeWorker.ts`, `stockfishPool.ts`, or standalone `uciEngine.ts` unit tests (`createLineBasedUciEngine` is covered indirectly via real Stockfish tests).
- **CI vs script**: `eval-labeled-examples.mjs` is not run separately in CI, because `labeledExamples.test.ts` already runs all 13 examples during `npm test`.

---

## 12. Player Details Tab & Phase Accuracy Engine

Added as a separate `#/details` tab alongside `#/results` (`Brilliant Moves`), sharing a segmented report tab bar in `src/App.tsx`:

- **Extended Chess.com API (`src/api/chessCom.ts`)**:
  - `fetchPlayerProfile()` now also parses `countryCode`, `followers`, `joined`, `lastOnline`, `status`, `league`, `isStreamer`, and `verified`.
  - `fetchPlayerStats()` calls `/pub/player/{username}/stats` for Rapid, Blitz, Bullet, Daily ratings/peaks/W-L-D records, Puzzles best/lowest, and Puzzle Rush best.
  - `convertRawGame()` extracts `userAccuracy`, `opponentAccuracy` (`raw.accuracies`), `userResultReason`, `opponentResultReason`, `eco`, `openingName`, `openingUrl`, and `moveCount`.
- **Game Phase & Stats Modules**:
  - `src/engine/gamePhase.ts`: `detectPositionPhase()`, monotonic `analyzePgnPhases()` (`opening` → `middlegame` → `endgame`), and `extractPgnOpeningMeta()`.
  - `src/engine/accuracyFormula.ts`: Lichess win-percent accuracy (`103.1668 * exp(-0.04354 * deltaWP) - 3.1669`), `classifyMoveQuality()` (`best | excellent | good | inaccuracy | mistake | blunder`), `computeCpLoss()` (capped at 1000 cp), and phase/quality aggregators (`ACCURACY_VERSION = '1.0.0'`).
  - `src/engine/playerStatsAnalyzer.ts`: `buildPlayerDetails()` computes W/L/D overall, by color, by time control, by phase reached/decided, terminations, top openings (overall/White/Black), rating trend, Chess.com official accuracy trend, day-of-week activity, streaks, best win, and deduplicated-game brilliant-move insights.
- **On-Demand Stockfish Phase Accuracy (`src/engine/phaseAccuracyRunner.ts`)**:
  - Evaluates each user move in the selected sample (`5 | 10 | 20 | All up to 50`) at depth `8 | 10 | 12` using `StockfishPool` (with fast-path skip when the user plays the engine's top move), streaming `onProgress` / `onPartialSummary` and supporting `cancel()`.
- **IndexedDB `v3` (`src/cache/brilliantCache.ts`)**:
  - Preserves existing `analyzedGames` (`ALGORITHM_VERSION = '3.1.0'`), `activeJobs`, and `summaries` stores.
  - Adds `playerStats` (keyed by `username`) and `gameAccuracies` (keyed by `${accuracyVersion}::d${depth}::${username}::${gameUrl}`, index `by-user-depth`).
  - Adds `loadCachedGamesForUser()` and `loadCachedAccuraciesForUser()` to hydrate returning visits and legacy cached summaries.
- **UI (`src/components/PlayerDetailsPage.tsx`, `src/components/PlayerDetailsCharts.tsx`)**:
  - Pure SVG `AccuracyRing`, `TrendLineChart` / `RatingLineChart`, `WldStackedBar`, and `MoveQualityBar`.
  - Sections: Player Identity & Ratings Hero, Accuracy & Game Phases (interactive Stockfish scanner + Opening/Middlegame/Endgame rings + move quality + per-game table + Chess.com official accuracy), Performance & Results (W/L/D, White/Black, time controls, rating trend, terminations), and Openings/Streaks/Patterns (top openings with `All | As White | As Black`, best win, streaks, game length, brilliant insights, 7-day activity).
- **Tests**:
  - `src/engine/__tests__/gamePhase.test.ts` (22 tests)
  - `src/engine/__tests__/playerStatsAnalyzer.test.ts` (5 tests)
  - `src/engine/__tests__/phaseAccuracyRunner.test.ts` (10 tests)
  - `src/components/__tests__/PlayerDetailsPage.test.tsx` (5 tests)
  - Extended `src/api/__tests__/chessCom.test.ts` (15 total tests)
  - Full suite: **11 test files, 104 tests passing**, strict `tsc --noEmit` clean, `vite build` clean.

---

## 13. Engine Selector, Sticky Mobile Tabs & Algorithm Lab (`#/lab`)

- **Stockfish 19 Variant Selector (`8ae01dd`)**:
  - `STOCKFISH_VARIANTS` in `src/config/brilliantConfig.ts` lets users toggle between **Lite (~1.8 MB, recommended)** and **Normal (~95 MB, full NNUE)**, isolated via `formatVariantVersion()` cache keys so evaluations never mix.
- **Always-Visible Sticky Tabs & Direct Lookup (`902b547`)**:
  - Sticky `grid-cols-4` nav bar (`Scan` / `Brilliants` / `Details` / `Lab` on mobile, full labels on desktop) rendered on every view except active scan progress.
  - `src/components/PlayerLookupCard.tsx` enables direct Player Details lookup without running a brilliant scan.
- **Algorithm Lab (`#/lab`, `src/engine/lab/`, `src/components/AlgorithmLabPage.tsx`)**:
  - Experimental side-by-side test suite — production defaults (`v3.1.0` and `accuracyFormula.ts v1.0.0`) remain unchanged.
  - **10 Brilliant Detectors** (`src/engine/lab/brilliantLab.ts`): `ours-v3`, verbatim pulled `mute-exchange-v8` (`src/engine/lab/upstream/open-brilly-finder/`, lazy-loaded ~478 kB Vite chunk), `whatsthisposition`, `wintrchess`, `wintrchess-lib`, `freechess-legacy`, `wazir`, `chess-analyzer-v2`, `en-croissant`, and `chesskit`.
  - **8 Accuracy (`CAPS2`) Formulas** (`src/engine/lab/accuracyLab.ts`): `ours-lichess-mean`, `lichess-official`, `whatsthisposition`, `wazir`, `chessgrader-caps2`, `chess-analyzer-v2`, `old-caps-v1`, and `freechess-buckets`.
  - **5 Move Classification Schemes** (`src/engine/lab/classificationLab.ts`): `chesscom-v2` (incl. `Great !`, `Miss`, and Dec 2026 heuristic `Tricky !?`), `wintrchess`, `wintrchess-lib`, `lichess`, and `freechess-legacy`.
  - **Provenance & Licenses**: Documented in `THIRD_PARTY.md` (exact repo URLs, commit SHAs, and AGPL-3.0/GPL-3.0 notices).
  - **CLI Benchmark**: `npm run eval:lab` (`scripts/eval-all-algorithms.mjs`) runs Stockfish 19 Lite across all 13 `src/data/labeledExamples.json` positions:
    - `Ours v3.1`: `13/13 (100.0%)` | FP: `0` | Missed: `0`
    - `WintrChess`, `Freechess`, `Wazir`, `Chesskit`: `12/13 (92.3%)` | FP: `1` | Missed: `0`
    - `WhatIsThisPos`, `WintrLib`, `Analyzer V2`: `11/13 (84.6%)` | FP: `1` | Missed: `1`
    - `Mute Exch v8`: `11/13 (84.6%)` | FP: `2` | Missed: `0`
    - `En Croissant`: `10/13 (76.9%)` | FP: `0` | Missed: `3`
  - **Tests**: `src/engine/lab/__tests__/algorithmLab.test.ts` (7 tests) + updated `src/components/__tests__/App.test.tsx`.

---

## 14. Workflow Preferences & Latest Status

- **Do NOT auto-push**: Always ask the user for confirmation before running `git push` (commit/stage locally only if requested or leave changes ready locally).
- **Keep `context.md` updated**: Update `context.md` after every message to reflect the latest state, decisions, and changes.
- **Current repo status (2026-12-23)**:
  - Last pushed commit on `origin/main`: `326aaac` (`Add Algorithm Lab (#/lab) with 10 Brilliant, 8 Accuracy, and 5 Grading test models`).
  - Local uncommitted change: Sections 14–15 updates to `context.md` (not pushed; waiting on user approval).

---

## 15. Chessigma 100-Game Brilliant Benchmark (`v3.1.0`, Read-Only Run)

Benchmarked the real detector (`findSacrificeCandidatesFromPgn` + `evaluateCandidateWithEngine`, Stockfish 19 Lite, depth 10→18→14) against `https://www.chessigma.com/benchmarks/brilliant/data` (`100` games, `7,552` half-moves, avg Elo `1309`, 1-based `ply`, `0` errors, `134.4s` across 3 workers). No detector code was modified.

- **Caught**: **`28 / 100`** (`28.0%` recall)
- **Missed**: **`72 / 100`**
  - **Step 1 (`33`)**: `22` continuing/already-hanging indirect sacrifices (`lossBefore >= lossAfter && lossBefore >= 2`), `10` `netSacrifice = 1` (`< MIN_NET_SACRIFICE = 2`), `1` promotion-subtraction (`#95 50...e1=Q+`, `raw=9, promoGain=8 → net=1`).
  - **Step 2 (`39`)**: `21` rejected by `real-sacrifice` check (depth-14 2-move non-pawn recovery — temporary/deflection/fork sacrifices with `epLost = 0.000` on most), `12` `confirm-pass` `epLost` only (`0.020–0.066`, 10/12 under 1400 Elo), `3` `confirm-pass` `epAlt >= 0.92` only (`#9, #32, #54`), `2` both `epLost` + `epAlt` (`#8, #25`), `1` `fast-pass` `epAlt = 1.000` (`#69`).
- **Extra Flagged / False Positives (`7` total — precision `28/35 = 80.0%`)**:
  - `2` same-side: `#47 25...Rf1+`, `#98 26.Rxe6` (Chess.com labeled the next move `27.Kxf1` instead).
  - `5` opponent-side: **`4` escaped check (`inCheckBefore = true`)** where `seeBeforeMove()` returns `0` (`#79 27...Kh7`, `#81 52...Rf6`, `#84 14.Kc1`, `#84 15.Kb1`), plus `#24 33...Bc4` (`epAlt = 0.915`, just under `0.92`).

---

## 16. `seeBeforeMove()` In-Check Fix & Isolated Odd-Split Experiments (Unpushed)

- **Applied fix (approved):** `seeBeforeMove()` in `src/engine/sacrificeFilter.ts` now uses a pseudo-legal SEE helper (`seePseudoLegal`) when `chessBefore.inCheck()` is `true` instead of returning `0`. Added synthetic unit test in `src/engine/__tests__/sacrificeFilter.test.ts` (`11/11` passing).
- **Split definition (0-based `#0–#99`, 50 games each):** Odd (`#1, #3, ..., #99`) = dev; Even (`#0, #2, ..., #98`) = locked final test.
- **Before vs. After `seeBeforeMove()` fix (`0` errors):**
  - Odd (dev): `15/50` → **`15/50`** caught | `35` → `35` missed | `3` → **`1`** false flags | precision `83.3%` → **`93.8%`** (`124 → 99` candidates)
  - Even (test): `13/50` → **`13/50`** caught | `37` → `37` missed | `4` → **`2`** false flags | precision `76.5%` → **`86.7%`** (`126 → 105` candidates)
- **Isolated experiments on Odd (dev) games ONLY (NOT applied to detector; Even untouched):**
  - **Baseline Odd:** `15/50` caught, `1` false flag, `93.8%` precision.
  - **Exp 1a (`REAL_SACRIFICE_LOOKAHEAD_USER_MOVES = 1`):** `+1` caught (`16/50`), `+0` false flags (`1`), `94.1%` precision.
  - **Exp 1b (`ENABLE_REAL_SACRIFICE_CHECK = false`):** `+10` caught (`25/50`), `+6` false flags (`7`), `78.1%` precision.
  - **Exp 2a (Allow already-hanging indirect, unconditional):** `+6` caught (`21/50`), `+5` false flags (`6`), `77.8%` precision.
  - **Exp 2c (Allow indirect if `!inCheckBefore`):** `+6` caught (`21/50`), `+3` false flags (`4`), `84.0%` precision.
  - **Exp 2b (Allow indirect if `!inCheckBefore && (check || capture)`):** `+4` caught (`19/50`), `+1` false flag (`2`), `90.5%` precision.
- **Repo state:** `seeBeforeMove()` fix + test committed and pushed as `d26d568`.

---

## 17. `1a + 2b` Split Validation, `1b` Analysis & 10-Algorithm Chessigma Benchmark (Local, Unpushed)

### A. `1a + 2b` Applied Locally *(NOT committed or pushed — waiting for approval)*
- `1a`: `REAL_SACRIFICE_LOOKAHEAD_USER_MOVES: 2 → 1` (`src/config/brilliantConfig.ts`)
- `2b`: Allow already-hanging unmoved pieces in `src/engine/sacrificeFilter.ts` when `!cleanBefore.inCheck()` and move is active (capture or check).
- **Odd (dev, 50 games):** `15/50 → 21/50` caught (`+6`), missed `35 → 29` (`S1:12, S2:17`), false flags `1 → 2` (`#29 7.Nxc3`, `#47 25...Rf1+`), precision **`91.3%`** (`21/23`). Zero unexpected new FPs.
- **Even (locked test, 50 games, run once, zero tuning):** `13/50 → 17/50` caught (`+4`), missed `37 → 33` (`S1:13, S2:20`), false flags `2 → 2` (`#24 33...Bc4`, `#72 15.Nxd5`), precision **`89.5%`** (`17/19`).
- **Combined (all 100 games):** `28/100 → 38/100` (`+10` catches), false flags `3 → 4`, precision **`90.5%`** (`38/42`, above 80% threshold).
- **Existing regression test trade-off (caused by `1a`):** `sacrificeFilter.test.ts` passed (`11/11`), `labeledExamples.test.ts` `12/13` (`hikaru-bxe5-fork` turned `true` because it recovers material on user move 2), `engineCheck.test.ts` `13/14` (direct `checkRealSacrifice` assertion on `Qd3xb5` expects `false` via 2-move `Qxb6` winback; `labeledExamples.test.ts` still rejects `qxb5` via `epLost`).

### B. `1b` Odd-Split Comparison (`10` Good Catches vs. `6` False Flags — NOT applied)
- Proposed general chess rule (unapplied): allow temporary/deflection sacrifices only when `#1` engine move (`epLost === 0`), `epAfter < 0.92`, `epAlt < 0.91`, and 1-move post-accept piece balance does not jump `>= +2` (`Δpiece <= 1`). On odd dev games, keeps **`7/10`** catches vs. **`1/6`** false flags (`22/50` caught, `2` FPs, `91.7%` precision).

### C. All 10 Algorithm Lab Detectors vs. Chessigma 100 Brilliants (`depth 14`, `237` positions, `97.0s`)
*(Recall exact over all `100` targets; `FP*` measured over the `137` non-target Step 1 candidates from the in-check-fixed baseline — lower bound for full-game FPs except `Ours v3.1` which scanned all `7,552` half-moves.)*
- `Chesskit`: `56/100` caught | `44` missed | `FP*=21` | `prec*=72.7%`
- `Analyzer V2`: `50/100` caught | `50` missed | `FP*=17` | `prec*=74.6%`
- `Mute Exch v8`: `48/100` caught | `52` missed | `FP*=5` | `prec*=90.6%`
- `Wazir`: `47/100` caught | `53` missed | `FP*=20` | `prec*=70.1%`
- `Freechess`: `46/100` caught | `54` missed | `FP*=5` | `prec*=90.2%`
- `WintrChess`: `42/100` caught | `58` missed | `FP*=5` | `prec*=89.4%`
- `WhatIsThisPos`: `41/100` caught | `59` missed | `FP*=0` | `prec*=100.0%`
- `Ours v3.1` (baseline w/ in-check fix): `28/100` caught | `72` missed | `FP*=3` | `prec*=90.3%` *(with local `1a+2b`: `38/100`, `4` FP, `90.5%`)*
- `WintrLib`: `21/100` caught | `79` missed | `FP*=2` | `prec*=91.3%`
- `En Croissant`: `21/100` caught | `79` missed | `FP*=8` | `prec*=72.4%`

- **Local uncommitted changes:** `src/config/brilliantConfig.ts` (`1a`), `src/engine/sacrificeFilter.ts` (`2b`), `context.md`. **Not pushed.**

---

## 18. `2b` Pushed (`d20a0c9`), Proposed `1b` Rule, & Full `Mute Exchange v8` Audit

- **Reverted `1a` (`REAL_SACRIFICE_LOOKAHEAD_USER_MOVES: 2`), kept `2b`, full test suite passed:** `13/13` files, `116/116` tests, `tsc --noEmit` clean.
- **`2b` alone benchmark (committed & pushed to `origin/main` as `d20a0c9`):**
  - Odd (dev, 50): `15/50 → 19/50` (`+4`), `2` FP (`#29 7.Nxc3`, `#47 25...Rf1+`), precision **`90.5%`** (`19/21`).
  - Even (test, 50): `13/50 → 15/50` (`+2`), `3` FP (`#24 33...Bc4`, `#72 15.Nxd5`, `#98 26.Rxe6`), precision **`83.3%`** (`15/18`).
  - Combined (100): **`34/100`** (`+6`), `5` FP, precision **`87.2%`** (`34/39`).
- **Proposed `1b` rule on Odd (dev) games ONLY (NOT applied to live detector):**
  - Rule: allow blocked `real-sacrifice` moves if `#1` engine move (`epLost === 0`), `epPlayed < 0.92`, `epAlt < 0.91`, and `Δpiece <= 1`.
  - On top of `2b` (`19/50`, `2` FP, `90.5%`):
    - **1-move `Δpiece <= 1`:** `+5` caught (`24/50`), `+0` FP (`2`), precision **`92.3%`** (`24/26`).
    - **Full-line `Δpiece <= 1`:** `+7` caught (`26/50`), `+1` FP (`3`), precision **`89.7%`** (`26/29`).
- **`Mute Exchange v8` across ALL `7,552` half-moves (`depth 12`, MultiPV 2 + 1 reply, cutoff `0.8193`, `0` errors, `59.4s`):**
  - Board gate (`offers.some(o => o[3] >= 2)`): `871` candidates, **`100/100`** targets passed gate.
  - Caught: **`47/100`** | Missed: `53` | Real false flags: **`6`** (`same:4, opp:2`) | Real precision: **`88.7%`** (`47/53`).
  - Split: Odd `26/50`, `4` FP (`86.7%`); Even `21/50`, `2` FP (`91.3%`).
- **`Mute Exchange v8` training, overlap & license:**
  - `HistGradientBoostingClassifier` (400 trees, lr `0.05`, max 31 leaves, 91 features, Stockfish 18 evidence) trained on `33,037` candidates (`7,806` Brilliant) from `7` titled accounts (`gothamchess`, `hansen`, `hikaru`, `knvb`, `magnuscarlsen`, `nelsi`, `witty_alien`), cutoff `0.8193` chosen via 5-fold game-grouped CV.
  - **Overlap with Chessigma 100 games:** **`0` shared game IDs** (checked `7,018` in `candidates.csv.gz` & `1,005` in `chesscom-review-moves.csv.gz`) and **`0` shared players**.
  - **License:** **`AGPL-3.0-only`** (`open-brilly-finder/THIRD_PARTY.md`; also notes `wintrchess-lib` is `AGPL-3.0-only`). Free to use/modify/host, **but** any network-served/public build containing it requires releasing the entire combined app under AGPL-3.0 (Section 13).
- **Repo state:** `d20a0c9` pushed to `origin/main`. Local uncommitted change: `context.md` only (not pushed).

---

## 19. 1-Move `Δpiece <= 1` Rule Tested & Reverted + License Audit

- **1-move `Δpiece <= 1` rule (applied locally in `src/engine/brilliantEvaluator.ts`, then REVERTED):**
  - Full test suite: **`115/116` passed** (`engineCheck.test.ts` `14/14` passed), **`1` failed** (`labeledExamples.test.ts`: `hikaru-bxe5-fork` flipped to `true` because `31.Rxd8` lands on move 2).
  - Locked Even split (run once, no tuning): **`17/50`** caught (`+2` vs `15/50`), missed `33` (`S1:13, S2:20`), false flags **`5`** (`#10 27.Rxg7`, `#24 33...Bc4`, `#72 15.Nxd5`, `#98 7.dxc5`, `#98 26.Rxe6`), precision **`77.3%`** (`17/22`, **below `80%`**).
  - **Outcome:** Failed both the all-tests-pass gate and the `>80%` precision gate → **reverted `src/engine/brilliantEvaluator.ts`** cleanly back to `d20a0c9`. Did NOT test the full-line version on even games.
- **License audit (read-only; no files changed):**
  - `stockfish` `19.0.2`: `GPL-3.0` (separate Web Worker `.js`/`.wasm` files in `public/stockfish/`, `Copying.txt` already shipped).
  - `chessops` `0.15.2`: `GPL-3.0-or-later` (directly imported ONLY by `src/engine/lab/upstream/open-brilly-finder/noSweatBrilliantExchange.ts`).
  - `Dash1971/open-brilly-finder` (`Mute Exchange v8`): `AGPL-3.0-only` (bundled in the lazy-loaded Algorithm Lab chunk; requires AGPL-3.0 + source link/notices for the entire combined web app when served publicly).
  - All other runtime packages are permissive (`chess.js` `BSD-2-Clause`, `react`/`react-dom`/`react-chessboard` `MIT`, `idb`/`lucide-react` `ISC`). Repo currently has **no root `LICENSE` file**.
- **Repo state:** Code matches `origin/main` at `d20a0c9`. Local uncommitted change: `context.md` only (not pushed).

---

## 20. Secret/Privacy Audit & Local AGPL-3.0 Release Prep (Unpushed)

- **Repository visibility:** **`PUBLIC`** (`https://github.com/darkKnight386/brilliant-counter`, `isPrivate: false`, `licenseInfo: null` on GitHub until `LICENSE` is pushed).
- **Secret & privacy audit (all 81 tracked files + full git history + `context.md`):**
  - **No passwords, API keys, tokens, private keys, or personal email addresses found.**
  - Git commit author uses GitHub's privacy email (`265321177+darkKnight386@users.noreply.github.com`), with full name `Chethan Kolli` visible in history.
  - **One personal local path found:** `README.md:32` contains `c:\Users\raghu\Desktop\random\website\brilliant-counter` (also present in initial commit `c97a3f2`). Left untouched pending user decision.
  - False-positive regex hits verified harmless: `token` (UCI/PGN move parsing & GitHub Actions `id-token: write`), `/home/web_user` (Emscripten default inside Stockfish JS).
- **Prepared locally (NOT committed, NOT pushed, visibility NOT changed):**
  - Added canonical GNU **AGPL-3.0** `LICENSE` (`661` lines) at repo root.
  - Added visible **Source Code (GitHub)**, **AGPL-3.0 License**, and **Third-Party Notices** links to `src/components/Footer.tsx` (preserving Stockfish GPL-3.0 + `Copying.txt` and `lichess-org/chess-openings` links), plus footer link assertions in `src/components/__tests__/App.test.tsx`.
  - Updated `THIRD_PARTY.md` to mark `Mute Exchange v8` & `wintrchess-lib` as `AGPL-3.0-only`, `chessops` as `GPL-3.0-or-later`, and added `chess.js` (`BSD-2-Clause`) + `React`/`react-chessboard`/`idb`/`lucide-react` (`MIT`/`ISC`).
- **README cleanup & license release:** Rewrote `README.md` with current features (`v3.1.0`, Stockfish Lite/Normal, Player Details, Algorithm Lab `#/lab`, scripts, layout, AGPL-3.0 & `THIRD_PARTY.md`), removing the personal Windows path from line 32 *(note: still present in initial commit `c97a3f2` unless history is rewritten)*.
- **Repo state:** Committing and pushing `LICENSE`, `THIRD_PARTY.md`, `README.md`, `src/components/Footer.tsx`, `src/components/__tests__/App.test.tsx`, and `context.md` to `origin/main` per user request.








