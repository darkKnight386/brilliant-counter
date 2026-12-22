import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { BRILLIANT_CONFIG, type StockfishVariant } from '../config/brilliantConfig';
import { ACCURACY_VERSION } from '../engine/accuracyFormula';
import type { AnalysisSummary } from '../engine/analysisRunner';
import type {
  AnalyzedGameRecord,
  FetchedGame,
  GameCountOption,
  GamePhaseAccuracy,
  PlayerProfile,
  PlayerStats,
  TimeControlFilter,
} from '../types/chess';

const DB_NAME = 'brilliant-counter-db';
const DB_VERSION = 3;

export interface SavedJobSession {
  jobId: 'active-scan';
  username: string;
  profile: PlayerProfile;
  limit: GameCountOption;
  timeControl: TimeControlFilter;
  engineVariant?: StockfishVariant;
  games: FetchedGame[];
  status: 'running' | 'paused';
  startedAt: number;
  elapsedMsBeforePause: number;
  updatedAt: number;
}

export interface StoredSummaryEntry {
  id: 'latest';
  summary: AnalysisSummary;
  savedAt: number;
}

export interface StoredPlayerStatsEntry {
  username: string;
  stats: PlayerStats;
  savedAt: number;
}

interface BrilliantCounterDbSchema extends DBSchema {
  analyzedGames: {
    key: string;
    value: AnalyzedGameRecord;
    indexes: {
      'by-user-version': [string, string];
    };
  };
  activeJobs: {
    key: string;
    value: SavedJobSession;
  };
  summaries: {
    key: string;
    value: StoredSummaryEntry;
  };
  playerStats: {
    key: string;
    value: StoredPlayerStatsEntry;
  };
  gameAccuracies: {
    key: string;
    value: GamePhaseAccuracy;
    indexes: {
      'by-user-depth': [string, number];
    };
  };
}

let dbPromise: Promise<IDBPDatabase<BrilliantCounterDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BrilliantCounterDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BrilliantCounterDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('analyzedGames')) {
          const store = db.createObjectStore('analyzedGames', { keyPath: 'cacheKey' });
          store.createIndex('by-user-version', ['username', 'algorithmVersion']);
        }
        if (!db.objectStoreNames.contains('activeJobs')) {
          db.createObjectStore('activeJobs', { keyPath: 'jobId' });
        }
        if (!db.objectStoreNames.contains('summaries')) {
          db.createObjectStore('summaries', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('playerStats')) {
          db.createObjectStore('playerStats', { keyPath: 'username' });
        }
        if (!db.objectStoreNames.contains('gameAccuracies')) {
          const store = db.createObjectStore('gameAccuracies', { keyPath: 'cacheKey' });
          store.createIndex('by-user-depth', ['username', 'depth']);
        }
      },
    });
  }
  return dbPromise;
}

export function buildGameCacheKey(
  gameUrl: string,
  username: string,
  algorithmVersion: string = BRILLIANT_CONFIG.ALGORITHM_VERSION
): string {
  return `${algorithmVersion}::${username.trim().toLowerCase()}::${gameUrl}`;
}

export function buildAccuracyCacheKey(
  gameUrl: string,
  username: string,
  depth: number,
  accuracyVersion: string = ACCURACY_VERSION
): string {
  return `${accuracyVersion}::d${depth}::${username.trim().toLowerCase()}::${gameUrl}`;
}

export async function getCachedGame(
  gameUrl: string,
  username: string,
  algorithmVersion: string = BRILLIANT_CONFIG.ALGORITHM_VERSION
): Promise<AnalyzedGameRecord | null> {
  const db = await getDb();
  const key = buildGameCacheKey(gameUrl, username, algorithmVersion);
  return (await db.get('analyzedGames', key)) ?? null;
}

export async function getCachedGamesBatch(
  gameUrls: string[],
  username: string,
  algorithmVersion: string = BRILLIANT_CONFIG.ALGORITHM_VERSION
): Promise<Map<string, AnalyzedGameRecord>> {
  const db = await getDb();
  const tx = db.transaction('analyzedGames', 'readonly');
  const store = tx.objectStore('analyzedGames');
  const results = new Map<string, AnalyzedGameRecord>();

  const lookups = await Promise.all(
    gameUrls.map(async (url) => {
      const key = buildGameCacheKey(url, username, algorithmVersion);
      const record = await store.get(key);
      return { url, record };
    })
  );

  for (const { url, record } of lookups) {
    if (record) {
      results.set(url, record);
    }
  }
  await tx.done;
  return results;
}

export async function putCachedGame(record: AnalyzedGameRecord): Promise<void> {
  const db = await getDb();
  await db.put('analyzedGames', record);
}

export async function saveActiveJob(session: SavedJobSession): Promise<void> {
  const db = await getDb();
  await db.put('activeJobs', session);
}

export async function loadActiveJob(): Promise<SavedJobSession | null> {
  const db = await getDb();
  return (await db.get('activeJobs', 'active-scan')) ?? null;
}

export async function clearActiveJob(): Promise<void> {
  const db = await getDb();
  await db.delete('activeJobs', 'active-scan');
}

export async function saveLastSummary(summary: AnalysisSummary): Promise<void> {
  const db = await getDb();
  await db.put('summaries', {
    id: 'latest',
    summary,
    savedAt: Date.now(),
  });
}

export async function loadLastSummary(): Promise<AnalysisSummary | null> {
  const db = await getDb();
  const entry = await db.get('summaries', 'latest');
  return entry?.summary ?? null;
}

export async function savePlayerStats(username: string, stats: PlayerStats): Promise<void> {
  const db = await getDb();
  const normalized = username.trim().toLowerCase();
  await db.put('playerStats', {
    username: normalized,
    stats,
    savedAt: Date.now(),
  });
}

export async function loadPlayerStats(username: string): Promise<PlayerStats | null> {
  const db = await getDb();
  const normalized = username.trim().toLowerCase();
  const entry = await db.get('playerStats', normalized);
  return entry?.stats ?? null;
}

export async function getCachedGameAccuracy(
  gameUrl: string,
  username: string,
  depth: number,
  accuracyVersion: string = ACCURACY_VERSION
): Promise<GamePhaseAccuracy | null> {
  const db = await getDb();
  const key = buildAccuracyCacheKey(gameUrl, username, depth, accuracyVersion);
  return (await db.get('gameAccuracies', key)) ?? null;
}

export async function getCachedGameAccuraciesBatch(
  gameUrls: string[],
  username: string,
  depth: number,
  accuracyVersion: string = ACCURACY_VERSION
): Promise<Map<string, GamePhaseAccuracy>> {
  const db = await getDb();
  const tx = db.transaction('gameAccuracies', 'readonly');
  const store = tx.objectStore('gameAccuracies');
  const results = new Map<string, GamePhaseAccuracy>();

  const lookups = await Promise.all(
    gameUrls.map(async (url) => {
      const key = buildAccuracyCacheKey(url, username, depth, accuracyVersion);
      const record = await store.get(key);
      return { url, record };
    })
  );

  for (const { url, record } of lookups) {
    if (record) {
      results.set(url, record);
    }
  }
  await tx.done;
  return results;
}

export async function putCachedGameAccuracy(record: GamePhaseAccuracy): Promise<void> {
  const db = await getDb();
  await db.put('gameAccuracies', record);
}

export async function loadCachedGamesForUser(
  username: string,
  algorithmVersion: string = BRILLIANT_CONFIG.ALGORITHM_VERSION
): Promise<AnalyzedGameRecord[]> {
  const db = await getDb();
  const normalized = username.trim().toLowerCase();
  const records = await db.getAllFromIndex('analyzedGames', 'by-user-version', [
    normalized,
    algorithmVersion,
  ]);
  return records.sort((a, b) => b.endTime - a.endTime);
}

export async function loadCachedAccuraciesForUser(
  username: string,
  depth?: number
): Promise<GamePhaseAccuracy[]> {
  const db = await getDb();
  const normalized = username.trim().toLowerCase();
  if (typeof depth === 'number') {
    const records = await db.getAllFromIndex('gameAccuracies', 'by-user-depth', [
      normalized,
      depth,
    ]);
    return records.sort((a, b) => b.endTime - a.endTime);
  }
  const all = await db.getAll('gameAccuracies');
  return all
    .filter((r) => r.username === normalized)
    .sort((a, b) => b.endTime - a.endTime);
}

export async function resetDbForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}
