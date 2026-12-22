import { BRILLIANT_CONFIG } from '../config/brilliantConfig';
import type {
  ChessComErrorCode,
  FetchedGame,
  GameCountOption,
  GameOutcome,
  PlayerProfile,
  PlayerStats,
  RatingModeStats,
  TimeClass,
  TimeControlFilter,
  UserColor,
} from '../types/chess';

const CHESS_COM_API_BASE = 'https://api.chess.com/pub';

export interface ChessComPlayerSideRaw {
  username: string;
  rating?: number;
  result?: string;
}

export interface ChessComGameRaw {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  accuracies?: {
    white?: number;
    black?: number;
  };
  white: ChessComPlayerSideRaw;
  black: ChessComPlayerSideRaw;
}

export class ChessComApiError extends Error {
  readonly code: ChessComErrorCode;
  readonly status?: number;

  constructor(code: ChessComErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'ChessComApiError';
    this.code = code;
    this.status = status;
  }
}

export interface FetchOptions {
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  baseRetryDelayMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

export interface FetchGamesOptions extends FetchOptions {
  limit: GameCountOption | number;
  timeControl: TimeControlFilter;
  onStatus?: (info: {
    monthsChecked: number;
    totalMonths: number;
    collected: number;
    currentArchiveUrl: string;
  }) => void;
}

export interface FetchGamesResult {
  username: string;
  games: FetchedGame[];
  totalChessGamesChecked: number;
  archivesChecked: number;
  totalArchives: number;
}

export function normalizeUsername(username: string): string {
  const cleaned = username.trim().toLowerCase();
  if (!cleaned) {
    throw new ChessComApiError('INVALID_INPUT', 'Please enter a Chess.com username.');
  }
  if (!/^[a-z0-9_-]+$/.test(cleaned)) {
    throw new ChessComApiError(
      'INVALID_INPUT',
      'Username can only contain letters, numbers, underscores, and hyphens.'
    );
  }
  return cleaned;
}

export function pgnHasMoves(pgn: string | undefined): boolean {
  if (!pgn || !pgn.trim()) return false;
  // Remove header tag pairs [Key "Value"], comments {...}, and NAGs $1
  let body = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\$\d+/g, ' ');
  // Remove variations iteratively (simple nested parentheses)
  while (/\([^()]*\)/.test(body)) {
    body = body.replace(/\([^()]*\)/g, ' ');
  }
  const tokens = body.trim().split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    if (/^\d+\.+$/.test(token)) continue;
    if (token === '1-0' || token === '0-1' || token === '1/2-1/2' || token === '*') continue;
    // Strip leading move number prefixes like "1.e4" or "1...e5"
    const stripped = token.replace(/^\d+\.+/, '');
    if (stripped && /^[KQRBNa-hO]/.test(stripped)) {
      return true;
    }
  }
  return false;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchJsonWithRetry<T>(
  url: string,
  options: FetchOptions = {},
  context: 'profile' | 'archives' | 'month' = 'month'
): Promise<T> {
  const fetchFn = options.fetchFn ?? fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const baseDelay = options.baseRetryDelayMs ?? BRILLIANT_CONFIG.API_RETRY_BASE_DELAY_MS;
  const maxRetries = options.maxRetries ?? BRILLIANT_CONFIG.API_MAX_RETRIES;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;
    try {
      response = await fetchFn(url, {
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      throw new ChessComApiError(
        'NETWORK_ERROR',
        'Could not reach Chess.com. Please check your internet connection and try again.'
      );
    }

    if (response.status === 404) {
      if (context === 'profile' || context === 'archives') {
        throw new ChessComApiError('USER_NOT_FOUND', 'Chess.com user not found.', 404);
      }
      throw new ChessComApiError('NETWORK_ERROR', `Archive not found (404): ${url}`, 404);
    }

    if (response.status === 429) {
      if (attempt >= maxRetries) {
        throw new ChessComApiError(
          'RATE_LIMITED',
          'Chess.com rate limit reached (429). Please wait a moment and try again.',
          429
        );
      }
      const retryAfterHeader = response.headers.get('Retry-After');
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const delayMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? retryAfterSec * 1000
          : baseDelay * Math.pow(2, attempt);
      await sleepFn(delayMs, options.signal);
      continue;
    }

    if (!response.ok) {
      throw new ChessComApiError(
        'NETWORK_ERROR',
        `Chess.com API returned HTTP ${response.status}.`,
        response.status
      );
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new ChessComApiError(
        'NETWORK_ERROR',
        'Received an invalid JSON response from Chess.com.'
      );
    }
  }

  throw new ChessComApiError(
    'RATE_LIMITED',
    'Chess.com rate limit reached (429). Please wait a moment and try again.',
    429
  );
}

function extractCountryCode(countryUrl?: string): string | undefined {
  if (!countryUrl) return undefined;
  const match = countryUrl.match(/\/country\/([A-Za-z]{2})$/);
  return match ? match[1].toUpperCase() : undefined;
}

export async function fetchPlayerProfile(
  username: string,
  options: FetchOptions = {}
): Promise<PlayerProfile> {
  const normalized = normalizeUsername(username);
  const data = await fetchJsonWithRetry<{
    username?: string;
    url?: string;
    avatar?: string;
    title?: string;
    name?: string;
    country?: string;
    followers?: number;
    joined?: number;
    last_online?: number;
    status?: string;
    league?: string;
    is_streamer?: boolean;
    verified?: boolean;
  }>(`${CHESS_COM_API_BASE}/player/${encodeURIComponent(normalized)}`, options, 'profile');

  return {
    username: (data.username ?? normalized).toLowerCase(),
    url: data.url ?? `https://www.chess.com/member/${normalized}`,
    avatar: data.avatar,
    title: data.title,
    name: data.name,
    country: data.country,
    countryCode: extractCountryCode(data.country),
    followers: typeof data.followers === 'number' ? data.followers : undefined,
    joined: typeof data.joined === 'number' ? data.joined : undefined,
    lastOnline: typeof data.last_online === 'number' ? data.last_online : undefined,
    status: data.status,
    league: data.league,
    isStreamer: typeof data.is_streamer === 'boolean' ? data.is_streamer : undefined,
    verified: typeof data.verified === 'boolean' ? data.verified : undefined,
  };
}

interface ChessComModeStatsRaw {
  last?: { rating?: number; date?: number };
  best?: { rating?: number; date?: number; game?: string };
  record?: { win?: number; loss?: number; draw?: number };
}

function parseModeStats(raw?: ChessComModeStatsRaw): RatingModeStats | undefined {
  if (!raw) return undefined;
  const current = typeof raw.last?.rating === 'number' ? raw.last.rating : null;
  const best = typeof raw.best?.rating === 'number' ? raw.best.rating : null;
  const wins = typeof raw.record?.win === 'number' ? raw.record.win : 0;
  const losses = typeof raw.record?.loss === 'number' ? raw.record.loss : 0;
  const draws = typeof raw.record?.draw === 'number' ? raw.record.draw : 0;
  if (current === null && best === null && wins === 0 && losses === 0 && draws === 0) {
    return undefined;
  }
  return {
    current,
    currentDate: typeof raw.last?.date === 'number' ? raw.last.date : null,
    best,
    bestDate: typeof raw.best?.date === 'number' ? raw.best.date : null,
    bestGameUrl: raw.best?.game,
    wins,
    losses,
    draws,
  };
}

export async function fetchPlayerStats(
  username: string,
  options: FetchOptions = {}
): Promise<PlayerStats> {
  const normalized = normalizeUsername(username);
  const data = await fetchJsonWithRetry<{
    chess_rapid?: ChessComModeStatsRaw;
    chess_blitz?: ChessComModeStatsRaw;
    chess_bullet?: ChessComModeStatsRaw;
    chess_daily?: ChessComModeStatsRaw;
    tactics?: { highest?: { rating?: number }; lowest?: { rating?: number } };
    puzzle_rush?: { best?: { score?: number } };
  }>(`${CHESS_COM_API_BASE}/player/${encodeURIComponent(normalized)}/stats`, options, 'profile');

  return {
    rapid: parseModeStats(data.chess_rapid),
    blitz: parseModeStats(data.chess_blitz),
    bullet: parseModeStats(data.chess_bullet),
    daily: parseModeStats(data.chess_daily),
    puzzlesBest:
      typeof data.tactics?.highest?.rating === 'number' ? data.tactics.highest.rating : null,
    puzzlesLowest:
      typeof data.tactics?.lowest?.rating === 'number' ? data.tactics.lowest.rating : null,
    puzzleRushBest:
      typeof data.puzzle_rush?.best?.score === 'number' ? data.puzzle_rush.best.score : null,
    fetchedAt: Date.now(),
  };
}

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

function resolveOutcome(
  userColor: UserColor,
  whiteResult?: string,
  blackResult?: string
): { outcome: GameOutcome; resultLabel: string } {
  const userResult = (userColor === 'w' ? whiteResult : blackResult)?.toLowerCase() ?? '';
  const oppResult = (userColor === 'w' ? blackResult : whiteResult)?.toLowerCase() ?? '';

  if (userResult === 'win') {
    return { outcome: 'win', resultLabel: userColor === 'w' ? '1-0' : '0-1' };
  }
  if (oppResult === 'win') {
    return { outcome: 'loss', resultLabel: userColor === 'w' ? '0-1' : '1-0' };
  }
  if (DRAW_RESULTS.has(userResult) || DRAW_RESULTS.has(oppResult)) {
    return { outcome: 'draw', resultLabel: '1/2-1/2' };
  }
  // Fallback when userResult is a loss condition
  if (userResult) {
    return { outcome: 'loss', resultLabel: userColor === 'w' ? '0-1' : '1-0' };
  }
  return { outcome: 'draw', resultLabel: '1/2-1/2' };
}

function normalizeTimeClass(rawTimeClass?: string): TimeClass | null {
  switch (rawTimeClass?.toLowerCase()) {
    case 'bullet':
    case 'blitz':
    case 'rapid':
    case 'daily':
      return rawTimeClass.toLowerCase() as TimeClass;
    default:
      return null;
  }
}

function parseHeaderValue(pgn: string, headerName: string): string | undefined {
  const re = new RegExp(`^\\[${headerName}\\s+"([^"]*)"\\]`, 'm');
  const match = pgn.match(re);
  return match?.[1]?.trim() || undefined;
}

function formatOpeningFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const slug = url.split('/openings/')[1]?.split('?')[0];
  if (!slug) return undefined;
  return decodeURIComponent(slug)
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countPgnFullMoves(pgn: string): number {
  let body = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\$\d+/g, ' ');
  while (/\([^()]*\)/.test(body)) {
    body = body.replace(/\([^()]*\)/g, ' ');
  }
  const tokens = body.trim().split(/\s+/).filter(Boolean);
  let plies = 0;
  for (const token of tokens) {
    if (/^\d+\.+$/.test(token)) continue;
    if (token === '1-0' || token === '0-1' || token === '1/2-1/2' || token === '*') continue;
    const stripped = token.replace(/^\d+\.+/, '');
    if (stripped && /^[KQRBNa-hO]/.test(stripped)) {
      plies++;
    }
  }
  return Math.ceil(plies / 2);
}

function convertRawGame(raw: ChessComGameRaw, normalizedUsername: string): FetchedGame | null {
  if (raw.rules !== 'chess') return null;
  if (!raw.pgn || !pgnHasMoves(raw.pgn)) return null;
  if (!raw.url) return null;

  const whiteName = raw.white?.username?.toLowerCase();
  const blackName = raw.black?.username?.toLowerCase();

  let userColor: UserColor;
  let userSide: ChessComPlayerSideRaw;
  let oppSide: ChessComPlayerSideRaw;

  if (whiteName === normalizedUsername) {
    userColor = 'w';
    userSide = raw.white;
    oppSide = raw.black;
  } else if (blackName === normalizedUsername) {
    userColor = 'b';
    userSide = raw.black;
    oppSide = raw.white;
  } else {
    return null;
  }

  const timeClass = normalizeTimeClass(raw.time_class);
  if (!timeClass) return null;

  const { outcome, resultLabel } = resolveOutcome(
    userColor,
    raw.white?.result,
    raw.black?.result
  );

  const userAccRaw = userColor === 'w' ? raw.accuracies?.white : raw.accuracies?.black;
  const oppAccRaw = userColor === 'w' ? raw.accuracies?.black : raw.accuracies?.white;
  const eco = parseHeaderValue(raw.pgn, 'ECO');
  const openingUrl = parseHeaderValue(raw.pgn, 'ECOUrl');
  const openingName =
    parseHeaderValue(raw.pgn, 'Opening') ?? formatOpeningFromUrl(openingUrl);

  return {
    url: raw.url,
    pgn: raw.pgn,
    endTime: raw.end_time,
    timeClass,
    timeControl: raw.time_control ?? '',
    rated: Boolean(raw.rated),
    userColor,
    userRating: typeof userSide.rating === 'number' ? userSide.rating : null,
    opponentUsername: oppSide?.username ?? 'Opponent',
    opponentRating: typeof oppSide?.rating === 'number' ? oppSide.rating : null,
    outcome,
    resultLabel,
    userAccuracy: typeof userAccRaw === 'number' ? userAccRaw : null,
    opponentAccuracy: typeof oppAccRaw === 'number' ? oppAccRaw : null,
    userResultReason: userSide.result?.toLowerCase(),
    opponentResultReason: oppSide?.result?.toLowerCase(),
    eco,
    openingName,
    openingUrl,
    moveCount: countPgnFullMoves(raw.pgn),
  };
}

export async function fetchPlayerGames(
  username: string,
  options: FetchGamesOptions
): Promise<FetchGamesResult> {
  const normalized = normalizeUsername(username);
  const archivesData = await fetchJsonWithRetry<{ archives?: string[] }>(
    `${CHESS_COM_API_BASE}/player/${encodeURIComponent(normalized)}/games/archives`,
    options,
    'archives'
  );

  const archives = archivesData.archives ?? [];
  if (archives.length === 0) {
    throw new ChessComApiError('NO_GAMES', `No games found for "${normalized}".`);
  }

  const maxGames = options.limit === 'all' ? Number.POSITIVE_INFINITY : options.limit;
  const collected: FetchedGame[] = [];
  const seenUrls = new Set<string>();
  let totalChessGamesChecked = 0;
  let archivesChecked = 0;

  // Fetch months ONE AT A TIME, newest first
  for (let i = archives.length - 1; i >= 0; i--) {
    const archiveUrl = archives[i];
    archivesChecked++;
    options.onStatus?.({
      monthsChecked: archivesChecked,
      totalMonths: archives.length,
      collected: collected.length,
      currentArchiveUrl: archiveUrl,
    });

    const monthData = await fetchJsonWithRetry<{ games?: ChessComGameRaw[] }>(
      archiveUrl,
      options,
      'month'
    );

    const monthGames = [...(monthData.games ?? [])].sort(
      (a, b) => (b.end_time ?? 0) - (a.end_time ?? 0)
    );

    for (const rawGame of monthGames) {
      const converted = convertRawGame(rawGame, normalized);
      if (!converted) continue;
      if (seenUrls.has(converted.url)) continue;
      seenUrls.add(converted.url);

      totalChessGamesChecked++;

      if (options.timeControl !== 'all' && converted.timeClass !== options.timeControl) {
        continue;
      }

      collected.push(converted);
      if (collected.length >= maxGames) {
        return {
          username: normalized,
          games: collected,
          totalChessGamesChecked,
          archivesChecked,
          totalArchives: archives.length,
        };
      }
    }
  }

  if (totalChessGamesChecked === 0) {
    throw new ChessComApiError(
      'NO_GAMES',
      `No standard chess games with moves found for "${normalized}".`
    );
  }

  if (collected.length === 0) {
    throw new ChessComApiError(
      'NO_MATCHING_GAMES',
      `Found ${totalChessGamesChecked} chess games for "${normalized}", but none matched the "${options.timeControl}" filter.`
    );
  }

  return {
    username: normalized,
    games: collected,
    totalChessGamesChecked,
    archivesChecked,
    totalArchives: archives.length,
  };
}
