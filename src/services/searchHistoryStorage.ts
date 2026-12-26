import {
  normalizeSearchEngineKey,
  type SearchEngineKey,
  type SearchSuggestionItem,
} from './searchSuggestions.ts';

export const SEARCH_HISTORY_STORAGE_KEY = 'minitab_search_history_v1';
const MAX_LOCAL_ENTRIES_PER_ENGINE = 25;
const MAX_DISMISSED_CLOUD_PER_ENGINE = 60;

export interface LocalSearchHistoryEntry {
  text: string;
  updatedAt: number;
}

export interface EngineHistoryBucket {
  entries: LocalSearchHistoryEntry[];
  dismissedCloud: string[];
}

export type SearchHistoryStoreData = Partial<Record<SearchEngineKey, EngineHistoryBucket>>;

function hasChromeLocalStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function sanitizeBucket(raw: unknown): EngineHistoryBucket {
  if (!raw || typeof raw !== 'object') {
    return { entries: [], dismissedCloud: [] };
  }
  const candidate = raw as Partial<EngineHistoryBucket>;
  const entries = Array.isArray(candidate.entries)
    ? candidate.entries
        .filter(
          (item): item is LocalSearchHistoryEntry =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof item.text === 'string' &&
            Boolean(item.text.trim()) &&
            typeof item.updatedAt === 'number',
        )
        .slice(0, MAX_LOCAL_ENTRIES_PER_ENGINE)
    : [];

  const dismissedCloud = Array.isArray(candidate.dismissedCloud)
    ? candidate.dismissedCloud
        .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        .slice(0, MAX_DISMISSED_CLOUD_PER_ENGINE)
    : [];

  return { entries, dismissedCloud };
}

function sanitizeStore(raw: unknown): SearchHistoryStoreData {
  if (!raw || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const next: SearchHistoryStoreData = {};
  for (const key of ['default', 'google', 'bing', 'baidu'] as const) {
    if (key in record) {
      next[key] = sanitizeBucket(record[key]);
    }
  }
  return next;
}

async function readStore(): Promise<SearchHistoryStoreData> {
  if (hasChromeLocalStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(SEARCH_HISTORY_STORAGE_KEY, (result) => {
          if (chrome.runtime?.lastError) {
            resolve({});
            return;
          }
          resolve(sanitizeStore(result?.[SEARCH_HISTORY_STORAGE_KEY]));
        });
      } catch {
        resolve({});
      }
    });
  }

  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    return raw ? sanitizeStore(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

async function writeStore(data: SearchHistoryStoreData): Promise<void> {
  if (hasChromeLocalStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [SEARCH_HISTORY_STORAGE_KEY]: data }, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // 忽略隐私模式或配额限制异常
  }
}

/**
 * 读取指定搜索引擎下的本地历史桶
 */
export async function getEngineHistoryBucket(engine?: string): Promise<EngineHistoryBucket> {
  const key = normalizeSearchEngineKey(engine);
  const store = await readStore();
  return store[key] ?? { entries: [], dismissedCloud: [] };
}

/**
 * 记录一次在当前搜索引擎下执行的搜索词
 */
export async function recordEngineSearch(engine: string | undefined, query: string): Promise<void> {
  const trimmed = query.trim();
  if (!trimmed) return;

  const key = normalizeSearchEngineKey(engine);
  const normalizedLower = trimmed.toLocaleLowerCase();
  const store = await readStore();
  const current = store[key] ?? { entries: [], dismissedCloud: [] };

  const filteredEntries = current.entries.filter(
    (entry) => entry.text.toLocaleLowerCase() !== normalizedLower,
  );
  const nextEntries: LocalSearchHistoryEntry[] = [
    { text: trimmed, updatedAt: Date.now() },
    ...filteredEntries,
  ].slice(0, MAX_LOCAL_ENTRIES_PER_ENGINE);

  const nextDismissed = current.dismissedCloud.filter((item) => item !== normalizedLower);

  store[key] = {
    entries: nextEntries,
    dismissedCloud: nextDismissed,
  };
  await writeStore(store);
}

/**
 * 删除单条搜索历史（同时屏蔽同词的云端账号历史避免立刻重现）
 */
export async function removeEngineHistoryItem(
  engine: string | undefined,
  text: string,
): Promise<EngineHistoryBucket> {
  const trimmed = text.trim();
  const key = normalizeSearchEngineKey(engine);
  const store = await readStore();
  const current = store[key] ?? { entries: [], dismissedCloud: [] };
  if (!trimmed) return current;

  const normalizedLower = trimmed.toLocaleLowerCase();
  const nextEntries = current.entries.filter(
    (entry) => entry.text.toLocaleLowerCase() !== normalizedLower,
  );
  const nextDismissed = [
    normalizedLower,
    ...current.dismissedCloud.filter((item) => item !== normalizedLower),
  ].slice(0, MAX_DISMISSED_CLOUD_PER_ENGINE);

  const updated: EngineHistoryBucket = {
    entries: nextEntries,
    dismissedCloud: nextDismissed,
  };
  store[key] = updated;
  await writeStore(store);
  return updated;
}

/**
 * 清空当前搜索引擎的本地搜索历史
 */
export async function clearEngineHistory(engine: string | undefined): Promise<EngineHistoryBucket> {
  const key = normalizeSearchEngineKey(engine);
  const store = await readStore();
  const current = store[key] ?? { entries: [], dismissedCloud: [] };
  const updated: EngineHistoryBucket = {
    entries: [],
    dismissedCloud: current.dismissedCloud,
  };
  store[key] = updated;
  await writeStore(store);
  return updated;
}

/**
 * 按当前输入关键词匹配本地历史（前缀匹配优先，其次子串匹配，再按最近时间排序）
 */
export function matchLocalHistoryEntries(
  entries: LocalSearchHistoryEntry[],
  query: string,
): SearchSuggestionItem[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return entries.map((entry) => ({
      text: entry.text,
      source: 'local_history' as const,
    }));
  }

  const prefixMatches: LocalSearchHistoryEntry[] = [];
  const substringMatches: LocalSearchHistoryEntry[] = [];

  for (const entry of entries) {
    const lower = entry.text.toLocaleLowerCase();
    if (lower.startsWith(normalizedQuery)) {
      prefixMatches.push(entry);
    } else if (lower.includes(normalizedQuery)) {
      substringMatches.push(entry);
    }
  }

  return [...prefixMatches, ...substringMatches].map((entry) => ({
    text: entry.text,
    source: 'local_history' as const,
  }));
}

export interface MergeSuggestionsParams {
  query: string;
  bucket: EngineHistoryBucket;
  remoteItems: SearchSuggestionItem[];
  limit?: number;
}

/**
 * 合并当前搜索引擎的本地历史、账号云端历史与实时搜索联想（自动去重并平衡配额）
 */
export function mergeHistoryAndSuggestions({
  query,
  bucket,
  remoteItems,
  limit = 8,
}: MergeSuggestionsParams): SearchSuggestionItem[] {
  const isZeroPrefix = query.trim().length === 0;
  const dismissedSet = new Set(bucket.dismissedCloud.map((item) => item.toLocaleLowerCase()));
  const localMatched = matchLocalHistoryEntries(bucket.entries, query);

  const cloudHistoryItems = remoteItems.filter(
    (item) =>
      item.source === 'account_history' && !dismissedSet.has(item.text.toLocaleLowerCase()),
  );
  const cloudAccountSet = new Set(
    cloudHistoryItems.map((item) => item.text.toLocaleLowerCase()),
  );

  // 合并历史记录（本地最近优先，若云端账号也存在该词则标记为 account_history 以展示账号同步标识）
  const combinedHistory: SearchSuggestionItem[] = [];
  const seen = new Set<string>();

  for (const localItem of localMatched) {
    const lower = localItem.text.toLocaleLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    combinedHistory.push({
      text: localItem.text,
      source: cloudAccountSet.has(lower) ? 'account_history' : 'local_history',
    });
  }

  for (const cloudItem of cloudHistoryItems) {
    const lower = cloudItem.text.toLocaleLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    combinedHistory.push({
      text: cloudItem.text,
      source: 'account_history',
    });
  }

  if (isZeroPrefix) {
    return combinedHistory.slice(0, limit);
  }

  const pureSuggestions: SearchSuggestionItem[] = [];
  for (const item of remoteItems) {
    if (item.source === 'account_history') continue;
    const lower = item.text.toLocaleLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    pureSuggestions.push({
      text: item.text,
      source: 'suggestion',
    });
  }

  // 输入关键词时：若有实时联想，历史记录最多占前 4 条，为新联想词留出充足空间
  const maxHistoryQuota =
    pureSuggestions.length > 0 ? Math.min(4, Math.max(1, Math.floor(limit / 2))) : limit;
  const primaryHistory = combinedHistory.slice(0, maxHistoryQuota);
  const remainingSlots = Math.max(0, limit - primaryHistory.length);
  const selectedSuggestions = pureSuggestions.slice(0, remainingSlots);

  // 若实时联想不足，允许剩余的历史记录补齐列表
  const leftoverSlots = limit - primaryHistory.length - selectedSuggestions.length;
  const extraHistory =
    leftoverSlots > 0
      ? combinedHistory.slice(maxHistoryQuota, maxHistoryQuota + leftoverSlots)
      : [];

  return [...primaryHistory, ...extraHistory, ...selectedSuggestions];
}
