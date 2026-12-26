import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { gsap } from 'gsap';
import styles from './index.module.css';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store/types';
import { setChooseEngine } from '../../store';
import type { SearchEngine } from '../../types.ts';
import { useI18n } from '../../hooks/useI18n';
import { DefaultSearch, Google, Bing, Baidu, CloseIcon } from '../../common/svgIcon';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  fetchEngineSuggestions,
  normalizeSearchEngineKey,
  type SearchEngineKey,
  type SearchSuggestionItem,
} from '../../services/searchSuggestions';
import {
  clearEngineHistory,
  getEngineHistoryBucket,
  mergeHistoryAndSuggestions,
  recordEngineSearch,
  removeEngineHistoryItem,
  type EngineHistoryBucket,
} from '../../services/searchHistoryStorage';

const searchEngineIconMap: Record<string, React.FC<{ className?: string }>> = {
  default: DefaultSearch,
  google: Google,
  bing: Bing,
  baidu: Baidu,
};

const DEV_PROXY_BASES = {
  googleBase: '/__dev_suggest/google',
  baiduBase: '/__dev_suggest/baidu',
  bingBase: '/__dev_suggest/bing',
};

const HistoryClockIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 20 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.6" />
    <path
      d="M10 6.2V10.2L12.7 11.9"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const Search: React.FC = () => {
  const [searchContent, setSearchContent] = useState('');
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [hasLocalHistory, setHasLocalHistory] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const dispatch = useDispatch();
  const { t } = useI18n();
  const enginesContainerRef = useRef<HTMLDivElement>(null);
  const enginesListRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);
  const latestRemoteItemsRef = useRef<SearchSuggestionItem[]>([]);
  const reducedMotion = useReducedMotion();

  const chooseEngine = useSelector((state: RootState) => state.config.chooseEngine);
  const normalizedEngine = normalizeSearchEngineKey(chooseEngine);
  const isDirectLinkValue = useSelector((state: RootState) => state.config.isDirectLink);
  const isDirectLink = Boolean(
    isDirectLinkValue === true ||
      (typeof isDirectLinkValue === 'string' && isDirectLinkValue === 'true'),
  );

  // 通用搜索函数生成器
  const createWebSearchFunction = useCallback(
    (url: string, paramKey: string = 'q') => {
      return (text: string) => {
        const searchUrl = `${url}${paramKey}=${encodeURIComponent(text)}`;
        isDirectLink ? (window.location.href = searchUrl) : window.open(searchUrl, '_blank');
      };
    },
    [isDirectLink],
  );

  // 请求指定引擎的远端建议与账号历史（优先走扩展后台携带浏览器 Cookie；本地预览模式下回退至 Vite 开发代理）
  const requestRemoteSuggestions = useCallback(
    async (engine: SearchEngineKey, query: string): Promise<SearchSuggestionItem[]> => {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        return new Promise((resolve) => {
          chrome.runtime.sendMessage(
            {
              type: 'FETCH_SEARCH_SUGGESTIONS',
              engine,
              query,
            },
            (response?: {
              success?: boolean;
              items?: SearchSuggestionItem[];
              data?: string[];
            }) => {
              if (chrome.runtime.lastError || !response?.success) {
                resolve([]);
                return;
              }
              if (Array.isArray(response.items)) {
                resolve(response.items);
                return;
              }
              if (Array.isArray(response.data)) {
                resolve(
                  response.data.map((text) => ({
                    text,
                    source: 'suggestion' as const,
                  })),
                );
                return;
              }
              resolve([]);
            },
          );
        });
      }

      if (import.meta.env.DEV) {
        try {
          return await fetchEngineSuggestions(engine, query, {
            bases: DEV_PROXY_BASES,
            includeCredentials: false,
            timeoutMs: 2600,
          });
        } catch {
          return [];
        }
      }

      return [];
    },
    [],
  );

  const closeDropdown = useCallback(() => {
    requestSeqRef.current += 1;
    setIsDropdownOpen(false);
    setSuggestions([]);
    setSelectedIndex(-1);
  }, []);

  const maintainFocus = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  // 默认搜索引擎搜索函数（带回退）
  const defaultSearchFunction = useCallback(
    (text: string) => {
      const fallbackSearch = createWebSearchFunction('https://www.google.com/search?', 'q');

      if (!chrome?.search?.query) {
        fallbackSearch(text);
        return;
      }

      try {
        chrome.search.query(
          {
            text,
            disposition: isDirectLink ? 'CURRENT_TAB' : 'NEW_TAB',
          },
          () => {
            if (chrome.runtime.lastError) {
              fallbackSearch(text);
            }
          },
        );
      } catch {
        fallbackSearch(text);
      }
    },
    [createWebSearchFunction, isDirectLink],
  );

  const initialEngines: SearchEngine[] = [
    {
      key: 'default',
      name: t('search_defaultEngine'),
      favicon: '',
      searchFunction: defaultSearchFunction,
    },
    {
      key: 'google',
      name: t('engines_google'),
      favicon: '',
      searchFunction: createWebSearchFunction('https://www.google.com/search?', 'q'),
    },
    {
      key: 'bing',
      name: t('engines_bing'),
      favicon: '',
      searchFunction: createWebSearchFunction('https://www.bing.com/search?', 'q'),
    },
    {
      key: 'baidu',
      name: t('engines_baidu'),
      favicon: '',
      searchFunction: createWebSearchFunction('https://www.baidu.com/s?', 'wd'),
    },
  ];

  const currentEngine =
    initialEngines.find((engine) => engine.key === chooseEngine) || initialEngines[0];

  useLayoutEffect(() => {
    const container = searchContainerRef.current;
    if (!container) return;

    const tween = gsap.fromTo(
      container,
      { autoAlpha: 0, y: reducedMotion ? 0 : 14, scale: reducedMotion ? 1 : 0.98 },
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: reducedMotion ? 0 : 0.45,
        ease: 'power3.out',
        force3D: true,
        clearProps: 'transform,opacity,visibility',
      },
    );
    return () => {
      tween.kill();
    };
  }, [reducedMotion]);

  useLayoutEffect(() => {
    if (!isMenuVisible || !enginesListRef.current) return;
    const tween = gsap.fromTo(
      enginesListRef.current,
      { autoAlpha: 0, y: reducedMotion ? 0 : -8, scale: reducedMotion ? 1 : 0.98 },
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: reducedMotion ? 0 : 0.2,
        ease: 'power2.out',
        force3D: true,
        clearProps: 'transform,opacity,visibility',
      },
    );
    return () => {
      tween.kill();
    };
  }, [isMenuVisible, reducedMotion]);

  const isDropdownVisible = isDropdownOpen && !isMenuVisible && suggestions.length > 0;

  useLayoutEffect(() => {
    if (!isDropdownVisible || !suggestionsRef.current) return;
    const list = suggestionsRef.current;
    const tween = gsap.fromTo(
      list,
      { autoAlpha: 0, y: reducedMotion ? 0 : -6 },
      {
        autoAlpha: 1,
        y: 0,
        duration: reducedMotion ? 0 : 0.18,
        ease: 'power2.out',
        force3D: true,
        clearProps: 'transform,opacity,visibility',
      },
    );
    return () => {
      tween.kill();
    };
  }, [isDropdownVisible, normalizedEngine, reducedMotion]);

  const applyMergedSuggestions = useCallback(
    (query: string, bucket: EngineHistoryBucket, remoteItems: SearchSuggestionItem[]) => {
      setHasLocalHistory(bucket.entries.length > 0);
      const merged = mergeHistoryAndSuggestions({
        query,
        bucket,
        remoteItems,
        limit: 8,
      });
      setSuggestions(merged);
      setSelectedIndex((prev) => (prev >= merged.length ? -1 : prev));
    },
    [],
  );

  // 当下拉激活、输入内容变化或搜索引擎切换时，即时匹配本地历史并异步拉取对应引擎的账号历史与联想
  useEffect(() => {
    if (!isDropdownOpen) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const seq = ++requestSeqRef.current;
    const currentQuery = searchContent;
    const currentEngineKey = normalizedEngine;
    latestRemoteItemsRef.current = [];
    setSelectedIndex(-1);

    // 1. 零延迟回显当前引擎的本地匹配历史
    void getEngineHistoryBucket(currentEngineKey).then((bucket) => {
      if (seq !== requestSeqRef.current) return;
      applyMergedSuggestions(currentQuery, bucket, []);
    });

    // 2. 防抖请求所选搜索引擎的账号云端历史与实时联想（空输入聚焦时 60ms 快速拉取，输入时 220ms 防抖）
    const delayMs = currentQuery.trim() ? 220 : 60;
    debounceTimerRef.current = setTimeout(async () => {
      const [remoteItems, latestBucket] = await Promise.all([
        requestRemoteSuggestions(currentEngineKey, currentQuery),
        getEngineHistoryBucket(currentEngineKey),
      ]);
      if (seq !== requestSeqRef.current) return;
      latestRemoteItemsRef.current = remoteItems;
      applyMergedSuggestions(currentQuery, latestBucket, remoteItems);
    }, delayMs);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    isDropdownOpen,
    searchContent,
    normalizedEngine,
    requestRemoteSuggestions,
    applyMergedSuggestions,
  ]);

  const handleEngineChange = (key: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    dispatch(setChooseEngine(key));
    setIsMenuVisible(false);
    setIsDropdownOpen(true);
    maintainFocus();
  };

  const toggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuVisible((prev) => !prev);
    maintainFocus();
  };

  const handleClearInput = () => {
    setSearchContent('');
    setIsDropdownOpen(true);
    setSelectedIndex(-1);
    maintainFocus();
  };

  const handleRemoveHistory = useCallback(
    async (item: SearchSuggestionItem, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const updatedBucket = await removeEngineHistoryItem(normalizedEngine, item.text);
      applyMergedSuggestions(searchContent, updatedBucket, latestRemoteItemsRef.current);
      maintainFocus();
    },
    [normalizedEngine, searchContent, applyMergedSuggestions, maintainFocus],
  );

  const handleClearEngineHistory = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const updatedBucket = await clearEngineHistory(normalizedEngine);
      applyMergedSuggestions(searchContent, updatedBucket, latestRemoteItemsRef.current);
      maintainFocus();
    },
    [normalizedEngine, searchContent, applyMergedSuggestions, maintainFocus],
  );

  // 执行搜索并写入当前搜索引擎历史记录
  const performSearch = useCallback(
    (query: string) => {
      const trimmedQuery = query.trim();
      if (!trimmedQuery || !currentEngine) return;

      setSearchContent(trimmedQuery);
      closeDropdown();
      void recordEngineSearch(normalizedEngine, trimmedQuery);
      currentEngine.searchFunction(trimmedQuery);
    },
    [currentEngine, closeDropdown, normalizedEngine],
  );

  const handleSuggestionClick = (suggestion: string, e?: React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    performSearch(suggestion);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();

      const selectedItem =
        isDropdownVisible && selectedIndex >= 0 && selectedIndex < suggestions.length
          ? suggestions[selectedIndex]
          : undefined;
      const searchQuery = selectedItem ? selectedItem.text.trim() : searchContent.trim();

      if (searchQuery) {
        performSearch(searchQuery);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isDropdownVisible || isMenuVisible) {
        e.preventDefault();
        setIsMenuVisible(false);
        closeDropdown();
      }
      return;
    }

    if (!isDropdownVisible) {
      if (e.key === 'ArrowDown') {
        setIsDropdownOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : prev));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : -1));
        break;
    }
  };

  // 点击外部区域时收起菜单与建议浮层
  useEffect(() => {
    if (!isMenuVisible && !isDropdownOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchContainerRef.current?.contains(target)) {
        return;
      }
      setIsMenuVisible(false);
      closeDropdown();
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuVisible, isDropdownOpen, closeDropdown]);

  const renderEngineIcon = (engine: SearchEngine, className?: string) => {
    const IconComponent = searchEngineIconMap[engine.key];
    if (IconComponent) {
      return <IconComponent className={`icon ${styles.defaultIcon} ${className || ''}`.trim()} />;
    }
    return null;
  };

  const isZeroPrefixMode = searchContent.trim().length === 0;
  const hasAnyHistoryInList = suggestions.some(
    (item) => item.source === 'local_history' || item.source === 'account_history',
  );

  return (
    <div
      ref={searchContainerRef}
      className={`${styles.searchContainer} ${
        isMenuVisible || isDropdownVisible ? styles.menuOpen : ''
      }`}
    >
      {/* 搜索引擎选择器 */}
      <div className={styles.enginesContainer} ref={enginesContainerRef}>
        <div
          className={`${styles.currentEngine} ${isMenuVisible ? styles.currentEngineActive : ''}`}
          onClick={toggleMenu}
          onMouseDown={(e) => e.preventDefault()}
          title={currentEngine?.name}
        >
          {renderEngineIcon(currentEngine!)}
        </div>

        {isMenuVisible && (
          <div
            ref={enginesListRef}
            className={styles.enginesList}
            onMouseDown={(e) => e.preventDefault()}
          >
            {initialEngines.map((engine) => (
              <div
                key={engine.key}
                className={`${styles.engineItem} ${
                  engine.key === chooseEngine ? styles.selected : ''
                }`}
                onClick={(e) => handleEngineChange(engine.key, e)}
                onMouseDown={(e) => e.preventDefault()}
              >
                {renderEngineIcon(engine)}
                <span>{engine.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 搜索输入框和清空按钮 */}
      <div className={styles.inputWrapper}>
        <input
          ref={inputRef}
          id="searchInput"
          className={styles.searchInput}
          type="text"
          placeholder={t('search_placeholder')}
          value={searchContent}
          onFocus={() => {
            setIsMenuVisible(false);
            setIsDropdownOpen(true);
          }}
          onClick={() => {
            if (!isDropdownOpen) {
              setIsDropdownOpen(true);
            }
          }}
          onChange={(e) => {
            setSearchContent(e.target.value);
            setIsDropdownOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
        />
        {searchContent && (
          <button
            onClick={handleClearInput}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={t('search_clearSearch')}
            type="button"
            className={styles.clearButton}
          >
            <CloseIcon className={styles.clearIcon} />
          </button>
        )}
      </div>

      {/* 搜索历史与实时联想浮层 — 与搜索胶囊完整等宽对齐 */}
      {isDropdownVisible && (
        <div className={styles.suggestionsList} ref={suggestionsRef} role="listbox">
          {isZeroPrefixMode && hasAnyHistoryInList && (
            <div className={styles.suggestionsHeader} onMouseDown={(e) => e.preventDefault()}>
              <span className={styles.suggestionsHeaderTitle}>
                {t('search_recentSearches')} · {currentEngine?.name}
              </span>
              {hasLocalHistory && (
                <button
                  type="button"
                  className={styles.clearHistoryButton}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleClearEngineHistory}
                >
                  {t('search_clearHistory')}
                </button>
              )}
            </div>
          )}

          {suggestions.map((item, index) => {
            const isHistory =
              item.source === 'local_history' || item.source === 'account_history';
            const isAccountHistory = item.source === 'account_history';

            return (
              <div
                key={`${item.source}-${item.text}-${index}`}
                role="option"
                aria-selected={index === selectedIndex}
                className={`${styles.suggestionItem} ${
                  index === selectedIndex ? styles.selected : ''
                }`}
                onClick={(e) => handleSuggestionClick(item.text, e)}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                {isHistory ? (
                  <HistoryClockIcon className={styles.historyIcon} />
                ) : (
                  <DefaultSearch className={styles.suggestionIcon} />
                )}
                <span className={styles.suggestionText}>{item.text}</span>

                {isAccountHistory && (
                  <span className={styles.accountBadge}>{t('search_accountHistoryBadge')}</span>
                )}

                {isHistory && (
                  <button
                    type="button"
                    className={styles.removeHistoryButton}
                    aria-label={`${t('search_removeHistoryItem')} ${item.text}`}
                    title={t('search_removeHistoryItem')}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => void handleRemoveHistory(item, e)}
                  >
                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M11.5 4.5L4.5 11.5M4.5 4.5l7 7"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Search;
