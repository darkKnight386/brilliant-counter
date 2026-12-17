import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type { AnalysisSummary } from '../engine/analysisRunner';
import type {
  AnalyzedGameRecord,
  FetchedGame,
  GameCountOption,
  PlayerProfile,
  TimeControlFilter,
} from '../types/chess';

const DB_NAME = 'brilliant-counter-db';
const DB_VERSION = 2;

export interface SavedJobSession {
  jobId: 'active-scan';
  username: string;
  profile: PlayerProfile;
  limit: GameCountOption;
  timeControl: TimeControlFilter;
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
