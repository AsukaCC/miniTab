import {
  fetchEngineSuggestions,
  normalizeSearchEngineKey,
  type SearchEngineKey,
  type SearchSuggestionItem,
} from './services/searchSuggestions';

chrome.runtime.onInstalled.addListener(() => {
  console.info('[background] Manifest V3 service worker installed');
});

type LegacyRequestType = 'FETCH_GOOGLE_SUGGESTIONS' | 'FETCH_BING_SUGGESTIONS';

interface SuggestionRequest {
  type: 'FETCH_SEARCH_SUGGESTIONS' | LegacyRequestType;
  engine?: SearchEngineKey;
  query: string;
}

interface SuggestionResponse {
  success: boolean;
  items: SearchSuggestionItem[];
  data: string[];
  error?: string;
}

function resolveEngineFromRequest(request: SuggestionRequest): SearchEngineKey {
  if (request.type === 'FETCH_GOOGLE_SUGGESTIONS') return 'google';
  if (request.type === 'FETCH_BING_SUGGESTIONS') return 'bing';
  return normalizeSearchEngineKey(request.engine);
}

function isSuggestionRequest(message: unknown): message is SuggestionRequest {
  if (typeof message !== 'object' || message === null) return false;
  const candidate = message as Partial<SuggestionRequest>;
  if (typeof candidate.query !== 'string') return false;
  return (
    candidate.type === 'FETCH_SEARCH_SUGGESTIONS' ||
    candidate.type === 'FETCH_GOOGLE_SUGGESTIONS' ||
    candidate.type === 'FETCH_BING_SUGGESTIONS'
  );
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isSuggestionRequest(message)) {
    return false;
  }

  const engine = resolveEngineFromRequest(message);
  fetchEngineSuggestions(engine, message.query, { includeCredentials: true })
    .then((items) =>
      sendResponse({
        success: true,
        items,
        data: items.map((item) => item.text),
      } satisfies SuggestionResponse),
    )
    .catch((error: unknown) => {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.warn(`[background] Suggestion fetch failed (${engine}):`, errorMessage);
      sendResponse({
        success: false,
        error: errorMessage,
        items: [],
        data: [],
      } satisfies SuggestionResponse);
    });

  // Keep the message channel open until the fetch promise settles.
  return true;
});
