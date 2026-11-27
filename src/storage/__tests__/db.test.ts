import { describe, expect, it } from 'vitest';
import {
  clearAllCache,
  deleteThread,
  getCachedPassages,
  getSettings,
  getThreads,
  saveSettings,
  saveThread,
  setCachedPassages,
  DEFAULT_SETTINGS,
} from '../db';
import type { ChatThread, RetrievedPassage } from '../../types/knowledge';

describe('storage/db (IndexedDB + in-memory fallback)', () => {
  it('saves, lists, and deletes conversation threads', async () => {
    const thread: ChatThread = {
      id: 'thread-test-1',
      title: 'Test Conversation',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        { id: 'm1', role: 'user', content: 'Hi', createdAt: 1000 },
      ],
    };

    await saveThread(thread);
    const list = await getThreads();
    expect(list.some((t) => t.id === 'thread-test-1')).toBe(true);

    await deleteThread('thread-test-1');
    const afterDelete = await getThreads();
    expect(afterDelete.some((t) => t.id === 'thread-test-1')).toBe(false);
  });

  it('stores and expires TTL-cached source passages', async () => {
    await clearAllCache();
    const passages: RetrievedPassage[] = [
      {
        id: 'wiki:1',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'Caching',
        snippet: 'A cache stores data for faster future retrieval.',
        url: 'https://en.wikipedia.org/wiki/Cache_(computing)',
        license: 'CC BY-SA 4.0',
      },
    ];

    await setCachedPassages('wikipedia', 'caching', passages, 1000, 5000);
    const hit = await getCachedPassages('wikipedia', 'caching', 5500);
    expect(hit).toHaveLength(1);

    const expired = await getCachedPassages('wikipedia', 'caching', 6500);
    expect(expired).toBeNull();
  });

  it('persists user settings', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, timeoutMs: 7500 });
    const loaded = await getSettings();
    expect(loaded.timeoutMs).toBe(7500);
  });
});
