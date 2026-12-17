# Brilliant Counter (!!)

Analyze any Chess.com player's recent or full game archive directly in your browser and find their **brilliant (`!!`) moves** — with zero backend, zero login, and zero API keys.

Live URL once deployed:
**`https://darkknight386.github.io/brilliant-counter/`**

---

## Features

- **Chess.com Published Data API**: Fetches player profiles and monthly game archives one month at a time (newest first) with automatic `429` exponential backoff.
- **2-Step Brilliant Detection**:
  1. **Fast Sacrifice Filter (Web Worker)**: Static exchange evaluation (SEE) across all your knights, bishops, rooks, and queen (catching pieces left hanging elsewhere too), rejecting equal trades, pawn-only sacs, forced single moves, trapped pieces, and known opening theory (`lichess-org/chess-openings`).
  2. **Stockfish 19 WASM Verification (Worker Pool)**: MultiPV 2 analysis using a fast depth-10 screen followed by depth-16 confirmation, user-POV expected points scoring, and rating-adjusted tolerances (`< 1200`).
- **Smart Local Caching**: IndexedDB stores analyzed games by `game URL + username + algorithm version`, plus active scan checkpoints so closing the tab or pausing resumes right where you stopped.
- **Interactive Results & Share Card**: Stats overview, monthly & time-control charts, clickable board gallery with step-through replay modal, and a downloadable PNG share card.
- **Tunable Rules**: Every threshold lives in `src/config/brilliantConfig.ts`.

---

## Deploying to GitHub Pages (Step-by-Step for Beginners)

### 1. Create a public repository on GitHub
1. Sign in to GitHub as **darkKnight386** and open **[github.com/new](https://github.com/new)**.
2. Set **Repository name** to **`brilliant-counter`**.
3. Keep visibility set to **Public** (free GitHub Pages hosting requires a public repo on free accounts).
4. **Do NOT** check "Add a README file", ".gitignore", or "Choose a license" — leave the new repo completely empty so pushing works cleanly.
5. Click **Create repository**.

### 2. Push your code from PowerShell
Open PowerShell inside the `brilliant-counter` folder (`c:\Users\raghu\Desktop\random\website\brilliant-counter`) and run:

```powershell
git add .
git commit -m "Initial commit: Brilliant Counter app"
git branch -M main
git remote add origin https://github.com/darkKnight386/brilliant-counter.git
git push -u origin main
```

### 3. Turn on GitHub Pages
1. Open your repository on GitHub (`https://github.com/darkKnight386/brilliant-counter`).
2. Click **Settings** (top tab) → **Pages** (left sidebar under *Code and automation*).
3. Under **Build and deployment → Source**, change the dropdown from *Deploy from a branch* to **GitHub Actions**.
4. Go to the **Actions** tab to watch the **"Test, Build, and Deploy to GitHub Pages"** workflow run (`npm test` → `npm run build` → deploy).
5. Once the workflow shows a green checkmark, your site is live at:
   **`https://darkknight386.github.io/brilliant-counter/`**

Every future `git push origin main` will automatically re-run tests, rebuild, and redeploy.

---

## Local Development

```powershell
npm install
npm test          # Run Vitest unit & real Stockfish integration tests
npm run eval:examples  # Report false positives & missed brilliants on labeled examples
npm run dev       # Start dev server at http://localhost:5173/brilliant-counter/
npm run build     # Typecheck + production build into dist/
npm run preview   # Preview production build under /brilliant-counter/
```

---

## Credits & Disclaimer

- *Not affiliated with Chess.com. Counts are estimates and may differ from Chess.com Game Review.*
- Chess engine: [Stockfish](https://github.com/official-stockfish/Stockfish) compiled to WASM via [stockfish.js](https://github.com/nmrugg/stockfish.js) ([GPL-3.0 License](https://www.gnu.org/licenses/gpl-3.0.html)).
- Opening theory dataset: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
