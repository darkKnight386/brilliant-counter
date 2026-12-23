# Third-Party Notices & Upstream Algorithm Provenance

The **Algorithm Lab** (`src/engine/lab/`) benchmarks experimental/test move-grading and accuracy algorithms pulled or adapted from public open-source repositories. `brilliant-counter`'s default production scanner (`v3.1.0`) and default accuracy calculation (`accuracyFormula.ts v1.0.0`) remain unchanged.

> **License note:** Several upstream projects referenced or pulled into the Algorithm Lab are licensed under copyleft terms (**AGPL-3.0** / **GPL-3.0**). Review these terms before redistributing builds publicly.

| Module / Source | Repository & Commit | License | How Used |
|---|---|---|---|
| **Mute Exchange v8 (`noSweatBrilliantExchange.ts`, `noSweatBrilliantExchangeModel.json`)** | [`Dash1971/open-brilly-finder`](https://github.com/Dash1971/open-brilly-finder) (`2b9ce539d271`, `studies/brilliant-exchange-2026-11-22/model/`) | AGPL-3.0-only | Pulled verbatim and lazy-loaded inside the Algorithm Lab (`src/engine/lab/upstream/open-brilly-finder/`). |
| **WintrChess** | [`WintrCat/wintrchess`](https://github.com/WintrCat/wintrchess) (`d145b2096895`) | GPL-3.0 | Brilliant, critical/great, danger-levels, trapped-piece, and point-loss rules adapted in `src/engine/lab/brilliantLab.ts`, `boardSafety.ts`, and `classificationLab.ts`. |
| **wintrchess-lib** | [`WintrCat/wintrchess-lib`](https://github.com/WintrCat/wintrchess-lib) (`6b434a463e94`) | AGPL-3.0-only | `isMoveImportant`, `minimumMaterialLoss: 2`, `-1` danger tolerance, `0.085` critical threshold, and `miss` (`0.7×–1.4×`) rules adapted. |
| **Freechess (Legacy)** | [`WintrCat/freechess`](https://github.com/WintrCat/freechess) (`c593326761ed`) | GPL-3.0 | Quadratic centipawn-loss thresholds and bucket accuracy values adapted. |
| **WhatIsThisPosition** | [`acunli/whatsthisposition`](https://github.com/acunli/whatsthisposition) (`0e386a85c0c5`) | GPL-3.0 | Fitted accuracy formula (`decay=0.07`, `1.444x - 43.3`), rating-adjusted `decisiveSlope` (`0.73× ≤2600`), `quietAlternative`, and declined-offer sacrifice check adapted. |
| **Wazir** | [`shreyashchandra/Wazir`](https://github.com/shreyashchandra/Wazir) (`a0fd308a5f51`) | See upstream repo | Fitted harmonic accuracy model (`slope=0.0015625`, `decay=0.1124375`, `floor=24.75`) and `isSacrifice` rule adapted. |
| **Chess-Analyzer- V2** | [`Krrish-Verma/Chess-Analyzer-`](https://github.com/Krrish-Verma/Chess-Analyzer-) (`051efa6aa229`) | Open source | Rating-scaled logistic EP (`baseScaleCp=235`, `ratingScaleAdjustment=0.12`) and V2 accuracy/brilliant constants adapted. |
| **ChessCheckracy / ChessGrader** | [`erkaltet/chess-checkracy`](https://github.com/erkaltet/chess-checkracy) (`1f685057a62b`) & [chessgrader.com/methodology](https://chessgrader.com/methodology/) | Public formula | CAPS2 approx `max(0, 100 - 7.2 * ΔEP%^1.75)` and legacy CAPS v1 display transform `100 - 100 * ((100 - acc)/100)^1.6`. |
| **En Croissant / Chesskit** | [`franciscoBSalgueiro/en-croissant`](https://github.com/franciscoBSalgueiro/en-croissant), [`GuillaumeSD/Chesskit`](https://github.com/GuillaumeSD/Chesskit) | GPL-3.0 / MIT | Simplified Brilliant / Splendid comparison rules. |
| **chessops** | [`niklasf/chessops`](https://github.com/niklasf/chessops) (npm dependency) | GPL-3.0-or-later | Required by pulled `noSweatBrilliantExchange.ts`. |
| **Stockfish 19** | [`nmrugg/stockfish.js`](https://github.com/nmrugg/stockfish.js) (via npm `stockfish`) | GPL-3.0 | Local WASM engine (Lite ~1.8 MB & Full ~95 MB). |
| **chess.js** | [`jhlywa/chess.js`](https://github.com/jhlywa/chess.js) (`1.4.0`) | BSD-2-Clause | Move generation, PGN parsing, and board state. |
| **React, react-chessboard, idb, lucide-react** | npm dependencies | MIT / ISC | UI framework, board component, IndexedDB wrapper, icons. |
