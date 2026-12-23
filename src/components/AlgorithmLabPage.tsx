import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Gauge,
  Loader2,
  Play,
  Sparkles,
  Square as StopIcon,
  XCircle,
} from 'lucide-react';
import {
  STOCKFISH_VARIANTS,
  type StockfishVariant,
} from '../config/brilliantConfig';
import labeledExamplesRaw from '../data/labeledExamples.json';
import {
  ACCURACY_ALGORITHMS,
  BRILLIANT_ALGORITHMS,
  classifyAcrossAllSchemes,
  collectSharedMoveEvidence,
  detectSacrificeWhatsthisposition,
  evaluateAllAccuracyAlgorithms,
  evaluateAllBrilliantAlgorithms,
  wasFreeMaterial,
  type AccuracyAlgoResult,
  type AccuracyMoveSample,
  type BrilliantAlgoId,
  type BrilliantAlgoResult,
  type LabClassificationComparison,
  type SharedMoveEvidence,
} from '../engine/lab';
import { fenSideToMove, scoreToExpectedPoints, scoreToUserCentipawns } from '../engine/uciParser';
import { StockfishPool } from '../workers/stockfishPool';
import { ChessMiniBoard } from './ChessMiniBoard';

interface LabeledExampleItem {
  id: string;
  name: string;
  fen: string;
  san: string;
  userColor: 'w' | 'b';
  rating: number;
  brilliant: boolean;
  source: string;
  notes: string;
}

const LABELED_EXAMPLES = labeledExamplesRaw as LabeledExampleItem[];

interface BenchmarkRow {
  id: BrilliantAlgoId;
  correct: number;
  total: number;
  falsePositives: number;
  missed: number;
}

interface AnalyzedMoveClassRow {
  moveLabel: string;
  san: string;
  cpBefore: number;
  cpAfter: number;
  epLossPct: number;
  comparisons: LabClassificationComparison[];
}

const SAMPLE_PGN = `[Event "Sample Sharp Game"]
[White "PlayerA"]
[Black "PlayerB"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+ c6 7. dxc6 bxc6 8. Bd3 Nd5 9. Nf3 Bd6 10. O-O O-O 11. Re1 f5 12. Nxe5 Bxe5 13. Rxe5 1-0`;

const SYNTHETIC_PROFILES: Record<string, { label: string; desc: string; samples: AccuracyMoveSample[] }> = {
  clean: {
    label: 'Clean Game',
    desc: 'Mostly top/excellent moves, small inaccuracies.',
    samples: [0, 5, 10, 0, 15, 0, 20, 0, 10, 5, 35, 0, 0, 15, 0].map((loss, i) => ({
      ply: i * 2 + 1,
      cpBefore: 40 + i * 10,
      cpAfter: 40 + i * 10 - loss,
      epBest: 1 / (1 + Math.exp(-0.00368208 * (40 + i * 10))),
      epPlayed: 1 / (1 + Math.exp(-0.00368208 * (40 + i * 10 - loss))),
      whiteCpBefore: 40 + i * 10,
    })),
  },
  shortBlunder: {
    label: 'Short + 1 Blunder',
    desc: 'Solid 11-move game with one -450 cp blunder (highlights floor & harmonic differences).',
    samples: [0, 10, 0, 20, 0, 15, 450, 10, 0, 5, 0].map((loss, i) => ({
      ply: i * 2 + 1,
      cpBefore: 80,
      cpAfter: 80 - loss,
      epBest: 1 / (1 + Math.exp(-0.00368208 * 80)),
      epPlayed: 1 / (1 + Math.exp(-0.00368208 * (80 - loss))),
      whiteCpBefore: 80,
    })),
  },
  chaotic: {
    label: 'Club Rollercoaster',
    desc: 'Mix of mistakes, inaccuracies, and sharp swings.',
    samples: [0, 80, 150, 20, 320, 40, 0, 110, 260, 15, 90, 0, 190, 30, 5].map((loss, i) => ({
      ply: i * 2 + 1,
      cpBefore: i % 2 === 0 ? 120 : -90,
      cpAfter: (i % 2 === 0 ? 120 : -90) - loss,
      epBest: 1 / (1 + Math.exp(-0.00368208 * (i % 2 === 0 ? 120 : -90))),
      epPlayed: 1 / (1 + Math.exp(-0.00368208 * ((i % 2 === 0 ? 120 : -90) - loss))),
      whiteCpBefore: i % 2 === 0 ? 120 : -90,
    })),
  },
};

function classBadgeTone(cls: string): string {
  switch (cls) {
    case 'brilliant':
      return 'bg-teal-500/20 text-teal-200 ring-teal-400/40';
    case 'great':
      return 'bg-sky-500/20 text-sky-200 ring-sky-400/40';
    case 'tricky':
      return 'bg-violet-500/20 text-violet-200 ring-violet-400/40';
    case 'best':
    case 'excellent':
      return 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40';
    case 'good':
      return 'bg-lime-500/15 text-lime-200 ring-lime-400/30';
    case 'inaccuracy':
      return 'bg-amber-500/20 text-amber-200 ring-amber-400/40';
    case 'mistake':
      return 'bg-orange-500/20 text-orange-200 ring-orange-400/40';
    case 'miss':
      return 'bg-rose-500/20 text-rose-200 ring-rose-400/40';
    case 'blunder':
      return 'bg-red-500/25 text-red-200 ring-red-400/50';
    default:
      return 'bg-slate-800 text-slate-300 ring-slate-700';
  }
}

export interface AlgorithmLabPageProps {
  engineVariant: StockfishVariant;
  onEngineVariantChange: (variant: StockfishVariant) => void;
}

export function AlgorithmLabPage({
  engineVariant,
  onEngineVariantChange,
}: AlgorithmLabPageProps) {
  const [labTab, setLabTab] = useState<'brilliant' | 'accuracy'>('brilliant');
  const [depth, setDepth] = useState<number>(14);

  // Brilliant lab state
  const [selectedPresetId, setSelectedPresetId] = useState<string>(LABELED_EXAMPLES[3]?.id ?? LABELED_EXAMPLES[0].id);
  const [fenBefore, setFenBefore] = useState<string>(LABELED_EXAMPLES[3]?.fen ?? LABELED_EXAMPLES[0].fen);
  const [fenPrevious, setFenPrevious] = useState<string>('');
  const [san, setSan] = useState<string>(LABELED_EXAMPLES[3]?.san ?? LABELED_EXAMPLES[0].san);
  const [userRating, setUserRating] = useState<number>(1500);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<SharedMoveEvidence | null>(null);
  const [brilliantResults, setBrilliantResults] = useState<BrilliantAlgoResult[] | null>(null);
  const [benchmarkRows, setBenchmarkRows] = useState<BenchmarkRow[] | null>(null);

  // Accuracy lab state
  const [syntheticKey, setSyntheticKey] = useState<string>('shortBlunder');
  const [pgnInput, setPgnInput] = useState<string>(SAMPLE_PGN);
  const [accSide, setAccSide] = useState<'w' | 'b'>('w');
  const [accRating, setAccRating] = useState<number>(1500);
  const [accSamples, setAccSamples] = useState<AccuracyMoveSample[]>(SYNTHETIC_PROFILES.shortBlunder.samples);
  const [accSourceLabel, setAccSourceLabel] = useState<string>('Synthetic: Short + 1 Blunder');
  const [classRows, setClassRows] = useState<AnalyzedMoveClassRow[]>([]);

  const poolRef = useRef<StockfishPool | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      poolRef.current?.dispose();
    };
  }, []);

  const preview = useMemo(() => {
    try {
      const c = new Chess(fenBefore);
      const orientation: 'white' | 'black' = c.turn() === 'b' ? 'black' : 'white';
      const move = c.move(san);
      return {
        valid: Boolean(move),
        fenAfter: move ? c.fen() : fenBefore,
        from: move?.from,
        to: move?.to,
        orientation,
      };
    } catch {
      return {
        valid: false,
        fenAfter: fenBefore,
        from: undefined,
        to: undefined,
        orientation: 'white' as const,
      };
    }
  }, [fenBefore, san]);

  const accuracyResults: AccuracyAlgoResult[] = useMemo(
    () => evaluateAllAccuracyAlgorithms(accSamples, accRating),
    [accSamples, accRating]
  );

  const handleSelectPreset = useCallback((id: string) => {
    const preset = LABELED_EXAMPLES.find((x) => x.id === id);
    if (!preset) return;
    setSelectedPresetId(id);
    setFenBefore(preset.fen);
    setFenPrevious('');
    setSan(preset.san);
    setUserRating(preset.rating);
    setEvidence(null);
    setBrilliantResults(null);
    setError(null);
  }, []);

  const ensurePool = useCallback((variant: StockfishVariant) => {
    if (poolRef.current && poolRef.current.variant === variant) {
      return poolRef.current;
    }
    poolRef.current?.dispose();
    const pool = new StockfishPool(1, variant);
    poolRef.current = pool;
    return pool;
  }, []);

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    setRunning(false);
    setStatusText('Cancelled.');
  }, []);

  const handleRunSingle = useCallback(async () => {
    setError(null);
    setBenchmarkRows(null);
    if (!preview.valid) {
      setError('Enter a valid FEN and legal SAN move before running.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setStatusText(`Running Stockfish ${STOCKFISH_VARIANTS[engineVariant].label} (depth ${depth}) + all 10 algorithms...`);

    try {
      const pool = ensurePool(engineVariant);
      const ev = await pool.runTask(
        (engine) =>
          collectSharedMoveEvidence({
            fenPrevious: fenPrevious.trim() || undefined,
            fenBefore: fenBefore.trim(),
            san: san.trim(),
            userRating,
            depth,
            engineVariant,
            engine,
            signal: controller.signal,
            includeOursFullCheck: true,
          }),
        controller.signal
      );
      setEvidence(ev);
      setBrilliantResults(evaluateAllBrilliantAlgorithms(ev));
      setStatusText(`Evaluated all 10 algorithms using ${STOCKFISH_VARIANTS[engineVariant].label} at depth ${depth}.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Algorithm evaluation failed.');
      setStatusText(null);
    } finally {
      setRunning(false);
    }
  }, [depth, engineVariant, ensurePool, fenBefore, fenPrevious, preview.valid, san, userRating]);

  const handleRunBenchmark = useCallback(async () => {
    setError(null);
    setEvidence(null);
    setBrilliantResults(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    const counts = new Map<BrilliantAlgoId, BenchmarkRow>();
    for (const algo of BRILLIANT_ALGORITHMS) {
      counts.set(algo.id, { id: algo.id, correct: 0, total: 0, falsePositives: 0, missed: 0 });
    }

    try {
      const pool = ensurePool(engineVariant);
      for (let i = 0; i < LABELED_EXAMPLES.length; i++) {
        const ex = LABELED_EXAMPLES[i];
        setStatusText(`Benchmarking ${i + 1}/${LABELED_EXAMPLES.length}: ${ex.name}...`);
        const ev = await pool.runTask(
          (engine) =>
            collectSharedMoveEvidence({
              fenBefore: ex.fen,
              san: ex.san,
              userRating: ex.rating,
              depth,
              engineVariant,
              engine,
              signal: controller.signal,
              includeOursFullCheck: true,
            }),
          controller.signal
        );
        const results = evaluateAllBrilliantAlgorithms(ev);
        for (const r of results) {
          const row = counts.get(r.id)!;
          row.total++;
          if (r.isBrilliant === ex.brilliant) row.correct++;
          else if (r.isBrilliant && !ex.brilliant) row.falsePositives++;
          else row.missed++;
        }
        setBenchmarkRows(
          [...counts.values()].sort((a, b) => b.correct - a.correct || a.falsePositives - b.falsePositives)
        );
      }
      setStatusText(`Completed ${LABELED_EXAMPLES.length}-position benchmark across all 10 algorithms.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Benchmark failed.');
      setStatusText(null);
    } finally {
      setRunning(false);
    }
  }, [depth, engineVariant, ensurePool]);

  const handleAnalyzePgn = useCallback(async () => {
    setError(null);
    const chess = new Chess();
    try {
      chess.loadPgn(pgnInput);
    } catch {
      setError('Could not parse PGN. Please paste a valid PGN.');
      return;
    }
    const history = chess.history({ verbose: true });
    if (history.length === 0) {
      setError('PGN contains no moves.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setClassRows([]);

    const samples: AccuracyMoveSample[] = [];
    const classes: AnalyzedMoveClassRow[] = [];
    let prevOppEpLoss: number | null = null;

    try {
      const pool = ensurePool(engineVariant);
      await pool.runTask(async (engine) => {
        if (engine.newGame) await engine.newGame(controller.signal);
        for (let i = 0; i < history.length; i++) {
          const m = history[i];
          setStatusText(`Analyzing ply ${i + 1}/${history.length} (${m.san})...`);
          const beforeRes = await engine.analyzePosition(m.before, Math.min(12, depth), 2, controller.signal);
          const l1 = beforeRes.lines[0];
          const l2 = beforeRes.lines[1];
          if (!l1?.score) continue;

          const sideBefore = fenSideToMove(m.before);
          const epBest = scoreToExpectedPoints(l1.score, sideBefore, m.color);
          const epSecond = l2?.score ? scoreToExpectedPoints(l2.score, sideBefore, m.color) : null;
          const cpBefore = scoreToUserCentipawns(l1.score, sideBefore, m.color) ?? (l1.score.type === 'mate' ? (l1.score.value > 0 ? 1000 : -1000) : 0);
          const whiteCpBefore = scoreToUserCentipawns(l1.score, sideBefore, 'w') ?? (l1.score.type === 'mate' ? (l1.score.value > 0 ? 1000 : -1000) : 0);
          const isTop = (l1.pv[0] ?? beforeRes.bestMove) === m.lan;

          let epPlayed = epBest;
          let cpAfter = cpBefore;
          let mateAfter: number | null = null;

          if (!isTop) {
            const afterRes = await engine.analyzePosition(m.after, Math.min(12, depth), 1, controller.signal);
            const al = afterRes.lines[0];
            if (al?.score) {
              const sideAfter = fenSideToMove(m.after);
              epPlayed = scoreToExpectedPoints(al.score, sideAfter, m.color);
              cpAfter = scoreToUserCentipawns(al.score, sideAfter, m.color) ?? (al.score.type === 'mate' ? (al.score.value > 0 ? 1000 : -1000) : 0);
              if (al.score.type === 'mate') {
                mateAfter = al.score.value * (sideAfter === m.color ? 1 : -1);
              }
            }
          }

          const epLoss = Math.max(0, epBest - epPlayed);
          if (m.color === accSide) {
            samples.push({
              ply: i + 1,
              san: m.san,
              cpBefore,
              cpAfter,
              epBest,
              epPlayed,
              whiteCpBefore,
            });
            const prevMove = i > 0 ? history[i - 1] : null;
            const isRecapture = Boolean(prevMove && prevMove.captured && m.to === prevMove.to);
            const capturedFree = Boolean(m.captured && wasFreeMaterial(m.before, m.to as never));
            const isSac = detectSacrificeWhatsthisposition(m.before, m.lan, prevMove?.before).length > 0;
            const mateBefore = l1.score.type === 'mate' ? l1.score.value * (sideBefore === m.color ? 1 : -1) : null;
            classes.push({
              moveLabel: m.color === 'w' ? `${Math.floor(i / 2) + 1}.` : `${Math.floor(i / 2) + 1}...`,
              san: m.san,
              cpBefore,
              cpAfter,
              epLossPct: epLoss * 100,
              comparisons: classifyAcrossAllSchemes({
                cpBefore,
                cpAfter,
                mateBefore,
                mateAfter,
                epBest,
                epPlayed,
                epSecond,
                prevOpponentEpLoss: prevOppEpLoss,
                isTopMove: isTop,
                isBook: false,
                isForced: new Chess(m.before).moves().length <= 1,
                isSacrifice: isSac,
                isRecapture,
                capturedFree,
                givesCheck: m.san.includes('+'),
                createsMateThreat: Boolean(mateAfter !== null && mateAfter > 0 && mateAfter <= 5),
                materialLossInLine: epLoss >= 0.2 ? 2 : 0,
                userRating: accRating,
              }),
            });
          } else {
            prevOppEpLoss = epLoss;
          }
        }
      }, controller.signal);

      setAccSamples(samples);
      setClassRows(classes);
      setAccSourceLabel(`Stockfish ${STOCKFISH_VARIANTS[engineVariant].label} (depth ${Math.min(12, depth)}) — ${samples.length} ${accSide === 'w' ? 'White' : 'Black'} moves`);
      setStatusText(`Finished comparing 8 accuracy formulas and 5 classifiers across ${samples.length} moves.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'PGN analysis failed.');
      setStatusText(null);
    } finally {
      setRunning(false);
    }
  }, [accRating, accSide, depth, engineVariant, ensurePool, pgnInput]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
      <div className="rounded-3xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-300">
              <FlaskConical className="h-3.5 w-3.5" />
              Experimental Test Algorithms
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-slate-100 sm:text-3xl">
              Algorithm Lab
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">
              Compare <strong>10 Brilliant-move detectors</strong> (including the verbatim pulled{' '}
              <code className="font-mono text-xs text-teal-300">Mute Exchange v8</code> GBDT model),{' '}
              <strong>8 CAPS2 accuracy formulas</strong>, and <strong>5 move-classification schemes</strong>{' '}
              side-by-side. Production scans still use <code className="font-mono text-xs text-slate-300">v3.1.0</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['lite', 'full'] as StockfishVariant[]).map((v) => {
              const meta = STOCKFISH_VARIANTS[v];
              const active = engineVariant === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => onEngineVariantChange(v)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/50'
                      : 'border border-slate-700 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  SF 19 {meta.label} ({meta.sizeLabel})
                </button>
              );
            })}
            <select
              aria-label="Search depth"
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200"
            >
              <option value={10}>Depth 10 (Fast)</option>
              <option value={14}>Depth 14 (Balanced)</option>
              <option value={18}>Depth 18 (Deep)</option>
            </select>
          </div>
        </div>

        {/* Sub-mode switcher */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:inline-flex">
          <button
            type="button"
            onClick={() => setLabTab('brilliant')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
              labTab === 'brilliant'
                ? 'bg-teal-400 text-slate-950 shadow-sm'
                : 'border border-slate-800 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Brilliant Detectors (10)
          </button>
          <button
            type="button"
            onClick={() => setLabTab('accuracy')}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
              labTab === 'accuracy'
                ? 'bg-teal-400 text-slate-950 shadow-sm'
                : 'border border-slate-800 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Gauge className="h-4 w-4" />
            Accuracy &amp; Grading (8)
          </button>
        </div>

        {statusText && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs text-teal-200">
            {running && <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-300" />}
            <span>{statusText}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>

      {/* Brilliant Detectors Lab */}
      {labTab === 'brilliant' && (
        <div className="mt-6 space-y-6">
          <section className="grid gap-5 rounded-3xl border border-slate-800 bg-slate-900/70 p-5 lg:grid-cols-[260px_1fr]">
            <div className="mx-auto w-full max-w-[240px]">
              <ChessMiniBoard
                id="lab-preview-board"
                fen={preview.valid ? preview.fenAfter : fenBefore}
                orientation={preview.orientation}
                fromSquare={preview.from}
                toSquare={preview.to}
                showBrilliantBadge={false}
                showNotation
              />
              <p className="mt-2 text-center text-[11px] text-slate-400">
                {preview.valid ? `Preview after ${san}` : 'Invalid FEN or illegal SAN'}
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="lab-preset">
                  Labeled Position Preset
                </label>
                <select
                  id="lab-preset"
                  value={selectedPresetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {LABELED_EXAMPLES.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      [{ex.brilliant ? 'EXPECTED !!' : 'NOT !!'}] {ex.name} ({ex.rating})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="lab-fen">
                    FEN Before Move
                  </label>
                  <input
                    id="lab-fen"
                    value={fenBefore}
                    onChange={(e) => setFenBefore(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="lab-san">
                    Move (SAN)
                  </label>
                  <input
                    id="lab-san"
                    value={san}
                    onChange={(e) => setSan(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="lab-rating">
                    Player Rating
                  </label>
                  <input
                    id="lab-rating"
                    type="number"
                    min={400}
                    max={3600}
                    value={userRating}
                    onChange={(e) => setUserRating(Number(e.target.value) || 1500)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400" htmlFor="lab-prev-fen">
                  Previous FEN (optional — enables declined-offer &amp; Mute Exchange v8 context)
                </label>
                <input
                  id="lab-prev-fen"
                  value={fenPrevious}
                  onChange={(e) => setFenPrevious(e.target.value)}
                  placeholder="Optional FEN before opponent's last move"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 font-mono text-xs text-slate-200 placeholder:text-slate-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={running || !preview.valid}
                  onClick={() => void handleRunSingle()}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-400 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-teal-300 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Run All 10 Algorithms
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleRunBenchmark()}
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-500/40 bg-teal-500/10 px-4 py-2 text-sm font-semibold text-teal-200 transition hover:bg-teal-500/20 disabled:opacity-50"
                >
                  <FlaskConical className="h-4 w-4" />
                  Benchmark All {LABELED_EXAMPLES.length} Presets
                </button>
                {running && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <StopIcon className="h-3.5 w-3.5" />
                    Stop
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Benchmark Leaderboard */}
          {benchmarkRows && (
            <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
              <h2 className="font-display text-lg font-bold text-slate-100">
                Labeled Benchmark Leaderboard ({benchmarkRows[0]?.total ?? 0}/{LABELED_EXAMPLES.length})
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Algorithm</th>
                      <th className="py-2 pr-3">Source</th>
                      <th className="py-2 pr-3 text-right">Correct</th>
                      <th className="py-2 pr-3 text-right">Accuracy</th>
                      <th className="py-2 pr-3 text-right">FP</th>
                      <th className="py-2 text-right">Missed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {benchmarkRows.map((row) => {
                      const meta = BRILLIANT_ALGORITHMS.find((a) => a.id === row.id)!;
                      const pct = row.total > 0 ? ((row.correct / row.total) * 100).toFixed(1) : '0.0';
                      return (
                        <tr key={row.id}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-100">{meta.name}</td>
                          <td className="py-2.5 pr-3 text-slate-400">{meta.license}</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-teal-300">
                            {row.correct}/{row.total}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono text-slate-200">{pct}%</td>
                          <td className="py-2.5 pr-3 text-right font-mono text-amber-300">{row.falsePositives}</td>
                          <td className="py-2.5 text-right font-mono text-rose-300">{row.missed}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Side-by-side Algorithm Cards */}
          <section className="grid gap-4 md:grid-cols-2">
            {BRILLIANT_ALGORITHMS.map((meta) => {
              const res = brilliantResults?.find((r) => r.id === meta.id);
              return (
                <article
                  key={meta.id}
                  className={`rounded-2xl border p-4 transition ${
                    res
                      ? res.isBrilliant
                        ? 'border-teal-400/50 bg-teal-950/20'
                        : 'border-slate-800 bg-slate-900/70'
                      : 'border-slate-800/80 bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-100">{meta.name}</h3>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            meta.kind === 'pulled-model'
                              ? 'bg-indigo-500/20 text-indigo-200'
                              : meta.kind === 'production'
                                ? 'bg-teal-500/20 text-teal-200'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {meta.kind === 'pulled-model' ? 'Pulled GBDT' : meta.kind === 'production' ? 'Default' : 'Adapted'}
                        </span>
                      </div>
                      <a
                        href={meta.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-teal-300"
                      >
                        {meta.sourceLabel} ({meta.license})
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {res && (
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold ring-1 ${
                            res.isBrilliant
                              ? 'bg-teal-500/20 text-teal-200 ring-teal-400/50'
                              : 'bg-slate-800/90 text-slate-400 ring-slate-700'
                          }`}
                        >
                          {res.isBrilliant ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                          {res.isBrilliant ? 'BRILLIANT' : 'NO'}
                        </span>
                        {res.scoreLabel && (
                          <span className="font-mono text-[10px] text-slate-400">{res.scoreLabel}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="mt-2 text-xs text-slate-400">
                    {res ? res.reason : meta.summary}
                  </p>

                  {res && res.gates.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {res.gates.map((g) => (
                        <span
                          key={g.label}
                          title={g.detail}
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ring-1 ${
                            g.passed
                              ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-300 ring-rose-500/30'
                          }`}
                        >
                          {g.passed ? '✓' : '✗'} {g.label}: {g.detail}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          {evidence && (
            <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
              <strong className="text-slate-200">Shared engine evidence:</strong>{' '}
              PV1 = <code className="font-mono text-teal-300">{evidence.beforeLines[0]?.uci ?? '—'}</code>{' '}
              ({evidence.beforeLines[0]?.mate !== null ? `#${evidence.beforeLines[0]?.mate}` : `${evidence.beforeLines[0]?.cp ?? '?'} cp`}),{' '}
              PV2 = <code className="font-mono text-slate-300">{evidence.beforeLines[1]?.uci ?? '—'}</code>{' '}
              ({evidence.beforeLines[1] ? (evidence.beforeLines[1].mate !== null ? `#${evidence.beforeLines[1].mate}` : `${evidence.beforeLines[1].cp ?? '?'} cp`) : 'none'}),{' '}
              Played ({evidence.san}) ={' '}
              {evidence.playedLine.mate !== null ? `#${evidence.playedLine.mate}` : `${evidence.playedLine.cp ?? '?'} cp`}.
            </section>
          )}
        </div>
      )}

      {/* Accuracy & Move Classification Lab */}
      {labTab === 'accuracy' && (
        <div className="mt-6 space-y-6">
          <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-100">
                  Input Game or Synthetic Profile
                </h2>
                <p className="text-xs text-slate-400">Active data: {accSourceLabel}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(SYNTHETIC_PROFILES).map(([key, prof]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSyntheticKey(key);
                      setAccSamples(prof.samples);
                      setClassRows([]);
                      setAccSourceLabel(`Synthetic: ${prof.label}`);
                    }}
                    title={prof.desc}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      accSourceLabel === `Synthetic: ${prof.label}` && syntheticKey === key
                        ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/50'
                        : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {prof.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_220px]">
              <textarea
                aria-label="PGN input"
                rows={4}
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100"
              />
              <div className="flex flex-col justify-between gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Side"
                    value={accSide}
                    onChange={(e) => setAccSide(e.target.value as 'w' | 'b')}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                  >
                    <option value="w">White</option>
                    <option value="b">Black</option>
                  </select>
                  <input
                    aria-label="Rating for rating-scaled accuracy"
                    type="number"
                    min={400}
                    max={3600}
                    value={accRating}
                    onChange={(e) => setAccRating(Number(e.target.value) || 1500)}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleAnalyzePgn()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-teal-300 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Analyze PGN
                </button>
                {running && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200"
                  >
                    Stop
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 8-formula bar comparison */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
            <h2 className="font-display text-lg font-bold text-slate-100">
              Accuracy Formula Comparison (8 Models)
            </h2>
            <div className="mt-4 space-y-3">
              {ACCURACY_ALGORITHMS.map((meta) => {
                const res = accuracyResults.find((r) => r.id === meta.id)!;
                const val = res.accuracy ?? 0;
                return (
                  <div key={meta.id} className="rounded-2xl border border-slate-800/80 bg-slate-950/50 p-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold text-slate-100">{meta.name}</span>
                        {meta.isDefault && (
                          <span className="ml-2 rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-teal-200">
                            Default
                          </span>
                        )}
                        <a
                          href={meta.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-2 inline-flex items-center gap-0.5 text-[11px] text-slate-400 hover:text-teal-300"
                        >
                          {meta.sourceLabel}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </div>
                      <span className="font-mono text-lg font-extrabold text-teal-300">
                        {res.accuracy !== null ? `${res.accuracy.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          meta.isDefault ? 'bg-teal-400' : 'bg-sky-400/80'
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
                      <code className="font-mono text-[10px] text-slate-300">{meta.formula}</code>
                      <span>{meta.reportedMae}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Move-by-move classification table */}
          {classRows.length > 0 && (
            <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
              <h2 className="font-display text-lg font-bold text-slate-100">
                Move-by-Move Grading Across 5 Schemes (incl. Great, Miss, Tricky !?)
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Move</th>
                      <th className="py-2 pr-3 text-right">EP Loss</th>
                      {classRows[0].comparisons.map((c) => (
                        <th key={c.scheme} className="py-2 pr-2 whitespace-nowrap">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {classRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-100 whitespace-nowrap">
                          {row.moveLabel} {row.san}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-slate-400">
                          {row.epLossPct.toFixed(1)}%
                        </td>
                        {row.comparisons.map((c) => (
                          <td key={c.scheme} className="py-2 pr-2 whitespace-nowrap">
                            <span
                              title={c.reason}
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${classBadgeTone(c.moveClass)}`}
                            >
                              {c.glyph} {c.moveClass}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
