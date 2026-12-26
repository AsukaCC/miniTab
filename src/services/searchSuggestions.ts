/**
 * 多搜索引擎账号云端历史与搜索联想解析/请求服务
 *
 * 支持引擎：
 * - google: 携带 google.com 登录 Cookie，解析 PERSONALIZED_QUERY（账号历史）与空输入最近搜索
 * - baidu:  携带 baidu.com 登录 Cookie，接入 sugrec（区分 type="his" 账号历史与 type="sug" 联想）
 * - bing:   接入 Bing OpenSearch 实时联想
 * - default: 优先尝试 Google（含个性化历史），网络不可达时自动回退至 Bing 联想
 */

export type SearchEngineKey = 'default' | 'google' | 'bing' | 'baidu';

export type SuggestionSource = 'local_history' | 'account_history' | 'suggestion';

export interface SearchSuggestionItem {
  text: string;
  source: SuggestionSource;
}

export interface SearchSuggestionEndpointBases {
  googleBase?: string;
  baiduBase?: string;
  bingBase?: string;
}

const DEFAULT_BASES: Required<SearchSuggestionEndpointBases> = {
  googleBase: 'https://www.google.com',
  baiduBase: 'https://www.baidu.com',
  bingBase: 'https://api.bing.com',
};

const HTML_ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

export function normalizeSearchEngineKey(engine?: string): SearchEngineKey {
  if (engine === 'google' || engine === 'bing' || engine === 'baidu') {
    return engine;
  }
  return 'default';
}

/**
 * 清理接口返回中的 HTML 高亮标签（如 <b>...</b>）与常见 HTML 实体
 */
export function cleanSuggestionText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (entity) => HTML_ENTITY_MAP[entity] ?? entity)
    .trim();
}

/**
 * 解析 Google `client=chrome` 响应
 * 格式: [query, suggestions[], descriptions[], urls[], { 'google:suggesttype': [...], 'google:suggestsubtypes': [[...]] }]
 */
export function parseGoogleChromeResponse(payload: unknown): SearchSuggestionItem[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
    return [];
  }

  const rawItems = payload[1] as unknown[];
  const meta =
    payload.length > 4 && payload[4] && typeof payload[4] === 'object'
      ? (payload[4] as Record<string, unknown>)
      : undefined;
  const suggestTypes = Array.isArray(meta?.['google:suggesttype'])
    ? (meta['google:suggesttype'] as unknown[])
    : [];
  const suggestSubtypes = Array.isArray(meta?.['google:suggestsubtypes'])
    ? (meta['google:suggestsubtypes'] as unknown[])
    : [];

  const results: SearchSuggestionItem[] = [];
  const seen = new Set<string>();

  rawItems.forEach((entry, index) => {
    if (typeof entry !== 'string') return;
    const text = cleanSuggestionText(entry);
    if (!text) return;

    const dedupeKey = text.toLocaleLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const typeStr = typeof suggestTypes[index] === 'string' ? suggestTypes[index] : '';
    const subtypes = Array.isArray(suggestSubtypes[index])
      ? (suggestSubtypes[index] as unknown[])
      : [];

    const isAccountHistory =
      typeStr === 'PERSONALIZED_QUERY' ||
      typeStr === 'PERSONALIZED_NAVIGATION' ||
      subtypes.includes(35);

    results.push({
      text,
      source: isAccountHistory ? 'account_history' : 'suggestion',
    });
  });

  return results;
}

/**
 * 解析 Google `client=gws-wiz&q=` 空输入（Zero-Prefix）响应
 * 仅提取当前登录 Google 账号的个人历史记录（type === 35），过滤公共热搜趋势（type === 0 / 46）
 */
export function parseGoogleZeroPrefixResponse(rawText: string): SearchSuggestionItem[] {
  if (!rawText) return [];

  let jsonCandidate = rawText.trim();
  // 处理 JSONP: window.google.ac.h(...)
  const jsonpMatch = jsonCandidate.match(/^[\w.]+\(([\s\S]*)\)\s*;?$/);
  if (jsonpMatch?.[1]) {
    jsonCandidate = jsonpMatch[1].trim();
  } else if (jsonCandidate.startsWith(")]}'")) {
    jsonCandidate = jsonCandidate.replace(/^\)\]\}'\s*/, '');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonCandidate);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed) || !Array.isArray(parsed[0])) {
    return [];
  }

  const entries = parsed[0] as unknown[];
  const results: SearchSuggestionItem[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
    const itemType = typeof entry[1] === 'number' ? entry[1] : -1;
    const subtypes = Array.isArray(entry[2]) ? (entry[2] as unknown[]) : [];
    const isPersonalHistory = itemType === 35 || subtypes.includes(35);
    if (!isPersonalHistory) continue;

    const text = cleanSuggestionText(entry[0]);
    if (!text) continue;
    const dedupeKey = text.toLocaleLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      text,
      source: 'account_history',
    });
  }

  return results;
}

/**
 * 解析百度 `sugrec` 响应
 * 格式: { g?: Array<{ type?: 'his' | 'sug'; sa?: string; q?: string }> }
 */
export function parseBaiduSugrecResponse(
  payload: unknown,
  isZeroPrefix = false,
): SearchSuggestionItem[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const group = (payload as { g?: unknown }).g;
  if (!Array.isArray(group)) {
    return [];
  }

  const results: SearchSuggestionItem[] = [];
  const seen = new Set<string>();

  for (const rawItem of group) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as { type?: unknown; sa?: unknown; q?: unknown };
    if (typeof item.q !== 'string') continue;

    const text = cleanSuggestionText(item.q);
    if (!text) continue;

    const isAccountHistory =
      isZeroPrefix ||
      item.type === 'his' ||
      (typeof item.sa === 'string' && item.sa.startsWith('h_'));

    if (isZeroPrefix && !isAccountHistory) continue;

    const dedupeKey = text.toLocaleLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      text,
      source: isAccountHistory ? 'account_history' : 'suggestion',
    });
  }

  return results;
}

/**
 * 解析 Bing OpenSearch 响应
 * 格式: [query, suggestions[]]
 */
export function parseBingOpenSearchResponse(payload: unknown): SearchSuggestionItem[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
    return [];
  }

  const results: SearchSuggestionItem[] = [];
  const seen = new Set<string>();

  for (const entry of payload[1] as unknown[]) {
    if (typeof entry !== 'string') continue;
    const text = cleanSuggestionText(entry);
    if (!text) continue;

    const dedupeKey = text.toLocaleLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      text,
      source: 'suggestion',
    });
  }

  return results;
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  includeCredentials: boolean,
  fetcher: typeof fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, {
      method: 'GET',
      credentials: includeCredentials ? 'include' : 'same-origin',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    return response;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface FetchEngineSuggestionsOptions {
  bases?: SearchSuggestionEndpointBases;
  includeCredentials?: boolean;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

/**
 * 按当前选中的搜索引擎请求对应的账号云端历史与实时搜索联想
 */
export async function fetchEngineSuggestions(
  engine: SearchEngineKey,
  query: string,
  options: FetchEngineSuggestionsOptions = {},
): Promise<SearchSuggestionItem[]> {
  const normalizedEngine = normalizeSearchEngineKey(engine);
  const trimmed = query.trim();
  const bases = { ...DEFAULT_BASES, ...options.bases };
  const includeCredentials = options.includeCredentials ?? true;
  const timeoutMs = options.timeoutMs ?? 3200;
  const fetcher = options.fetcher ?? globalThis.fetch;

  if (normalizedEngine === 'google') {
    if (!trimmed) {
      const url = `${bases.googleBase}/complete/search?client=gws-wiz&q=`;
      const response = await fetchWithTimeout(url, timeoutMs, includeCredentials, fetcher);
      return parseGoogleZeroPrefixResponse(await response.text());
    }
    const url = `${bases.googleBase}/complete/search?client=chrome&q=${encodeURIComponent(trimmed)}`;
    const response = await fetchWithTimeout(url, timeoutMs, includeCredentials, fetcher);
    return parseGoogleChromeResponse(await response.json());
  }

  if (normalizedEngine === 'baidu') {
    const url = trimmed
      ? `${bases.baiduBase}/sugrec?prod=pc&from=pc_web&wd=${encodeURIComponent(trimmed)}`
      : `${bases.baiduBase}/sugrec?prod=pc_his&from=pc_web`;
    const response = await fetchWithTimeout(url, timeoutMs, includeCredentials, fetcher);
    return parseBaiduSugrecResponse(await response.json(), !trimmed);
  }

  if (normalizedEngine === 'bing') {
    if (!trimmed) {
      return [];
    }
    const url = `${bases.bingBase}/osjson.aspx?query=${encodeURIComponent(trimmed)}`;
    const response = await fetchWithTimeout(url, timeoutMs, includeCredentials, fetcher);
    return parseBingOpenSearchResponse(await response.json());
  }

  // default 引擎：优先尝试 Google（含账号个性化历史），不可达时自动回退 Bing
  if (!trimmed) {
    try {
      const url = `${bases.googleBase}/complete/search?client=gws-wiz&q=`;
      const response = await fetchWithTimeout(
        url,
        Math.min(timeoutMs, 2000),
        includeCredentials,
        fetcher,
      );
      return parseGoogleZeroPrefixResponse(await response.text());
    } catch {
      return [];
    }
  }

  try {
    const googleUrl = `${bases.googleBase}/complete/search?client=chrome&q=${encodeURIComponent(trimmed)}`;
    const response = await fetchWithTimeout(
      googleUrl,
      Math.min(timeoutMs, 2200),
      includeCredentials,
      fetcher,
    );
    return parseGoogleChromeResponse(await response.json());
  } catch {
    const bingUrl = `${bases.bingBase}/osjson.aspx?query=${encodeURIComponent(trimmed)}`;
    const response = await fetchWithTimeout(bingUrl, timeoutMs, includeCredentials, fetcher);
    return parseBingOpenSearchResponse(await response.json());
  }
}
