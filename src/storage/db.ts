import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ChatThread, RetrievedPassage, SourceId, UserSettings } from '../types/knowledge';

export const CORE_SOURCE_IDS: readonly SourceId[] = [
  'wikipedia',
  'wikidata',
  'wikivoyage',
  'wikisource',
  'openalex',
  'stackexchange',
  'dictionary',
  'openmeteo',
  'arxiv',
];

export const ALL_SOURCE_IDS: readonly SourceId[] = [
  'wikipedia',
  'wikidata',
  'wikivoyage',
  'wikisource',
  'wiktionary',
  'wikiquote',
  'wikibooks',
  'wikinews',
  'openalex',
  'crossref',
  'arxiv',
  'openlibrary',
  'gutendex',
  'stackexchange',
  'hackernews',
  'dictionary',
  'openmeteo',
  'worldbank',
  'spaceflight',
];

export const DEFAULT_AI_MODEL_ID = 'HuggingFaceTB/SmolLM2-135M-Instruct';

export const DEFAULT_SETTINGS: UserSettings = {
  enabledSources: [...ALL_SOURCE_IDS],
  routingMode: 'auto',
  synthesisMode: 'extractive',
  aiEngine: 'auto',
  aiModelId: DEFAULT_AI_MODEL_ID,
  timeoutMs: 5000,
  cacheTtlMs: 15 * 60 * 1000,
  theme: 'system',
};

export interface CachedQueryRecord {
  readonly key: string;
  readonly sourceId: SourceId;
  readonly query: string;
  readonly passages: readonly RetrievedPassage[];
  readonly storedAt: number;
  readonly expiresAt: number;
}

interface ChatbotDbSchema extends DBSchema {
  threads: {
    key: string;
    value: ChatThread;
    indexes: { 'by-updatedAt': number };
  };
  cache: {
    key: string;
    value: CachedQueryRecord;
    indexes: { 'by-expiresAt': number };
  };
  settings: {
    key: string;
    value: UserSettings;
  };
}

const DB_NAME = 'open-source-chatbot-db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'user-settings';

const memoryThreads = new Map<string, ChatThread>();
const memoryCache = new Map<string, CachedQueryRecord>();
let memorySettings: UserSettings = { ...DEFAULT_SETTINGS };

let dbPromise: Promise<IDBPDatabase<ChatbotDbSchema>> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<ChatbotDbSchema> | null> {
  if (!hasIndexedDb()) {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<ChatbotDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('threads')) {
          const threadStore = db.createObjectStore('threads', { keyPath: 'id' });
          threadStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('cache')) {
          const cacheStore = db.createObjectStore('cache', { keyPath: 'key' });
          cacheStore.createIndex('by-expiresAt', 'expiresAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    }).catch(() => {
      dbPromise = null;
      return null as unknown as IDBPDatabase<ChatbotDbSchema>;
    });
  }
  try {
    const db = await dbPromise;
    return db ?? null;
  } catch {
    return null;
  }
}

export function buildCacheKey(sourceId: SourceId, normalizedQuery: string): string {
  return `${sourceId}:${normalizedQuery.trim().toLowerCase()}`;
}

export async function getThreads(): Promise<ChatThread[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(memoryThreads.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const list = await db.getAllFromIndex('threads', 'by-updatedAt');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveThread(thread: ChatThread): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryThreads.set(thread.id, thread);
    return;
  }
  await db.put('threads', thread);
}

export async function deleteThread(threadId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryThreads.delete(threadId);
    return;
  }
  await db.delete('threads', threadId);
}

export async function getCachedPassages(
  sourceId: SourceId,
  normalizedQuery: string,
  now = Date.now(),
): Promise<readonly RetrievedPassage[] | null> {
  const key = buildCacheKey(sourceId, normalizedQuery);
  const db = await getDb();
  if (!db) {
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
      return null;
    }
    return entry.passages;
  }
  const entry = await db.get('cache', key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    await db.delete('cache', key);
    return null;
  }
  return entry.passages;
}

export async function setCachedPassages(
  sourceId: SourceId,
  normalizedQuery: string,
  passages: readonly RetrievedPassage[],
  ttlMs: number,
  now = Date.now(),
): Promise<void> {
  if (ttlMs <= 0) return;
  const key = buildCacheKey(sourceId, normalizedQuery);
  const record: CachedQueryRecord = {
    key,
    sourceId,
    query: normalizedQuery,
    passages,
    storedAt: now,
    expiresAt: now + ttlMs,
  };
  const db = await getDb();
  if (!db) {
    memoryCache.set(key, record);
    return;
  }
  await db.put('cache', record);
}

export async function clearExpiredCache(now = Date.now()): Promise<number> {
  const db = await getDb();
  if (!db) {
    let removed = 0;
    for (const [key, entry] of memoryCache.entries()) {
      if (entry.expiresAt <= now) {
        memoryCache.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
  const tx = db.transaction('cache', 'readwrite');
  const index = tx.store.index('by-expiresAt');
  let removed = 0;
  for await (const cursor of index.iterate(IDBKeyRange.upperBound(now))) {
    await cursor.delete();
    removed += 1;
  }
  await tx.done;
  return removed;
}

export async function clearAllCache(): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryCache.clear();
    return;
  }
  await db.clear('cache');
}

export async function getCacheCount(): Promise<number> {
  const db = await getDb();
  if (!db) {
    return memoryCache.size;
  }
  return db.count('cache');
}

export async function getSettings(): Promise<UserSettings> {
  const db = await getDb();
  if (!db) {
    return { ...memorySettings };
  }
  const saved = await db.get('settings', SETTINGS_KEY);
  if (!saved) {
    return { ...DEFAULT_SETTINGS };
  }
  const validSourceSet = new Set<SourceId>(ALL_SOURCE_IDS);
  const cleanedSources = (saved.enabledSources ?? []).filter((id) =>
    validSourceSet.has(id),
  );
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    enabledSources:
      cleanedSources.length > 0 ? cleanedSources : [...DEFAULT_SETTINGS.enabledSources],
  };
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const db = await getDb();
  if (!db) {
    memorySettings = { ...settings };
    return;
  }
  await db.put('settings', settings, SETTINGS_KEY);
}
