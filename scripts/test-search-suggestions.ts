import assert from 'node:assert/strict';
import {
  fetchEngineSuggestions,
  parseBaiduSugrecResponse,
  parseBingOpenSearchResponse,
  parseGoogleChromeResponse,
  parseGoogleZeroPrefixResponse,
} from '../src/services/searchSuggestions.ts';
import {
  clearEngineHistory,
  getEngineHistoryBucket,
  mergeHistoryAndSuggestions,
  recordEngineSearch,
  removeEngineHistoryItem,
} from '../src/services/searchHistoryStorage.ts';

// 模拟内存 localStorage 供本地历史按引擎隔离测试使用
const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => memoryStorage.set(key, value),
    removeItem: (key: string) => memoryStorage.delete(key),
    clear: () => memoryStorage.clear(),
  },
  configurable: true,
});

// 1. 测试 Google client=chrome 个性化账号历史与普通联想解析
const googleTypingParsed = parseGoogleChromeResponse([
  'react',
  ['react router', 'react docs', 'react native', 'React Router'],
  ['', '', '', ''],
  [],
  {
    'google:suggesttype': ['PERSONALIZED_QUERY', 'QUERY', 'QUERY', 'QUERY'],
    'google:suggestsubtypes': [[512, 433], [], [35], []],
  },
]);

assert.deepEqual(googleTypingParsed, [
  { text: 'react router', source: 'account_history' },
  { text: 'react docs', source: 'suggestion' },
  { text: 'react native', source: 'account_history' },
]);

// 2. 测试 Google client=gws-wiz 空输入（Zero-Prefix）账号历史提取（过滤公共热搜）
const googleZeroPrefixParsed = parseGoogleZeroPrefixResponse(
  `window.google.ac.h([[["<b>claude</b> code &#39;mcp&#39;",35,[512]],["今日热搜八卦",0,[131]],["vite &amp; chrome extension",35,[512,433]],["热门趋势",46,[143]]],{"q":""}])`,
);

assert.deepEqual(googleZeroPrefixParsed, [
  { text: "claude code 'mcp'", source: 'account_history' },
  { text: 'vite & chrome extension', source: 'account_history' },
]);

// 3. 测试百度 sugrec 账号历史（his）与联想（sug）解析
const baiduTypingParsed = parseBaiduSugrecResponse({
  q: 'deepseek',
  g: [
    { type: 'his', sa: 'h_1', q: 'deepseek r1 本地部署' },
    { type: 'sug', sa: 's_1', q: 'deepseek官网' },
    { type: 'sug', sa: 'h_2', q: 'deepseek api' },
  ],
});

assert.deepEqual(baiduTypingParsed, [
  { text: 'deepseek r1 本地部署', source: 'account_history' },
  { text: 'deepseek官网', source: 'suggestion' },
  { text: 'deepseek api', source: 'account_history' },
]);

const baiduZeroPrefixParsed = parseBaiduSugrecResponse(
  {
    g: [
      { type: 'his', q: '百度账号最近搜索1' },
      { type: 'his', q: '百度账号最近搜索2' },
    ],
  },
  true,
);
assert.equal(baiduZeroPrefixParsed.length, 2);
assert.equal(baiduZeroPrefixParsed[0].source, 'account_history');

// 4. 测试 Bing OpenSearch 解析
const bingParsed = parseBingOpenSearchResponse(['ts', ['typescript', 'tsconfig']]);
assert.deepEqual(bingParsed, [
  { text: 'typescript', source: 'suggestion' },
  { text: 'tsconfig', source: 'suggestion' },
]);

// 5. 测试 fetchEngineSuggestions 携带 credentials: 'include' 以及 default 引擎故障自动回退 Bing
const capturedRequests: Array<{ url: string; credentials?: RequestCredentials }> = [];
const mockFetcher: typeof fetch = async (input, init) => {
  const url = String(input);
  capturedRequests.push({ url, credentials: init?.credentials });

  if (url.includes('www.google.com')) {
    throw new Error('Simulated Google network timeout');
  }
  if (url.includes('api.bing.com')) {
    return new Response(JSON.stringify(['vite', ['vite config', 'vitest']]), { status: 200 });
  }
  if (url.includes('www.baidu.com/sugrec?prod=pc_his')) {
    return new Response(
      JSON.stringify({ g: [{ type: 'his', q: '百度云端历史记录' }] }),
      { status: 200 },
    );
  }
  return new Response('[]', { status: 200 });
};

const fallbackDefaultItems = await fetchEngineSuggestions('default', 'vite', {
  fetcher: mockFetcher,
  includeCredentials: true,
});
assert.deepEqual(fallbackDefaultItems, [
  { text: 'vite config', source: 'suggestion' },
  { text: 'vitest', source: 'suggestion' },
]);
assert.ok(
  capturedRequests.every((req) => req.credentials === 'include'),
  'All extension background requests must include credentials for account cookies',
);

const baiduZeroItems = await fetchEngineSuggestions('baidu', '', {
  fetcher: mockFetcher,
  includeCredentials: true,
});
assert.deepEqual(baiduZeroItems, [{ text: '百度云端历史记录', source: 'account_history' }]);

// 6. 测试不同搜索引擎之间的本地历史隔离、云端合并去重与单条屏蔽
await recordEngineSearch('google', 'React 19 Compiler');
await recordEngineSearch('google', 'Apple Liquid Glass HIG');
await recordEngineSearch('baidu', '通义千问 API');

const googleBucket = await getEngineHistoryBucket('google');
const baiduBucket = await getEngineHistoryBucket('baidu');
const bingBucket = await getEngineHistoryBucket('bing');

assert.equal(googleBucket.entries.length, 2);
assert.equal(baiduBucket.entries.length, 1);
assert.equal(bingBucket.entries.length, 0);

const mergedGoogleTyping = mergeHistoryAndSuggestions({
  query: 'apple',
  bucket: googleBucket,
  remoteItems: [
    { text: 'apple liquid glass hig', source: 'account_history' },
    { text: 'apple developer', source: 'account_history' },
    { text: 'apple store', source: 'suggestion' },
  ],
});

assert.deepEqual(mergedGoogleTyping, [
  { text: 'Apple Liquid Glass HIG', source: 'account_history' },
  { text: 'apple developer', source: 'account_history' },
  { text: 'apple store', source: 'suggestion' },
]);

// 删除单条云端/本地记录后，该词同时从本地历史移除且在云端历史中被屏蔽
const afterRemoveBucket = await removeEngineHistoryItem('google', 'apple developer');
const mergedAfterRemove = mergeHistoryAndSuggestions({
  query: 'apple',
  bucket: afterRemoveBucket,
  remoteItems: [
    { text: 'apple developer', source: 'account_history' },
    { text: 'apple store', source: 'suggestion' },
  ],
});
assert.ok(!mergedAfterRemove.some((item) => item.text === 'apple developer'));

// 清空本地历史后，本地条目归零
const afterClearBucket = await clearEngineHistory('google');
assert.equal(afterClearBucket.entries.length, 0);

console.log('Multi-engine search history and suggestion tests passed', {
  googleTypingCount: googleTypingParsed.length,
  googleZeroPrefixCount: googleZeroPrefixParsed.length,
  baiduTypingCount: baiduTypingParsed.length,
  defaultFallbackCount: fallbackDefaultItems.length,
});
