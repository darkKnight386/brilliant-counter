import { describe, it, expect } from 'vitest';
import {
  formatVariantVersion,
  STOCKFISH_VARIANTS,
} from '../../config/brilliantConfig';
import { getStockfishPoolSize, getStockfishWorkerUrls } from '../stockfishPool';

describe('Stockfish engine variants', () => {
  it('keeps Lite cache key version backward-compatible and isolates Normal/Full', () => {
    expect(formatVariantVersion('3.1.0', 'lite')).toBe('3.1.0');
    expect(formatVariantVersion('3.1.0')).toBe('3.1.0');
    expect(formatVariantVersion('3.1.0', 'full')).toBe('3.1.0-full');
    expect(formatVariantVersion('1.0.0', 'full')).toBe('1.0.0-full');
  });

  it('resolves correct script and wasm URLs for Lite and Normal builds', () => {
    const lite = getStockfishWorkerUrls('lite');
    expect(lite.scriptUrl).toContain(STOCKFISH_VARIANTS.lite.scriptFile);
    expect(lite.wasmUrl).toContain(STOCKFISH_VARIANTS.lite.wasmFile);

    const full = getStockfishWorkerUrls('full');
    expect(full.scriptUrl).toContain(STOCKFISH_VARIANTS.full.scriptFile);
    expect(full.wasmUrl).toContain(STOCKFISH_VARIANTS.full.wasmFile);
  });

  it('caps worker pool concurrency safely for Normal vs Lite', () => {
    expect(getStockfishPoolSize('lite')).toBeGreaterThanOrEqual(1);
    expect(getStockfishPoolSize('lite')).toBeLessThanOrEqual(STOCKFISH_VARIANTS.lite.maxWorkers);
    expect(getStockfishPoolSize('full')).toBeGreaterThanOrEqual(1);
    expect(getStockfishPoolSize('full')).toBeLessThanOrEqual(STOCKFISH_VARIANTS.full.maxWorkers);
    expect(STOCKFISH_VARIANTS.full.maxWorkers).toBe(2);
  });
});
