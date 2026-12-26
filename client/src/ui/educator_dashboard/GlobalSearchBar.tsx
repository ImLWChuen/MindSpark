import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { SearchResponse, SearchResultItem } from '@shared/types/search.types.js';
import { clientConfig } from '@infra/configuration/index.js';
import { searchService } from '@service/search_service/index.js';

interface GlobalSearchBarProps {
  placeholder?: string;
  ariaLabel?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  onSelectResult: (item: SearchResultItem) => void;
}

const GROUP_LABELS: Array<{
  key: keyof SearchResponse['groups'];
  label: string;
}> = [
  { key: 'learners', label: 'Learners' },
  { key: 'activities', label: 'Learning Activities' },
  { key: 'reports', label: 'Progress Reports' },
  { key: 'notes', label: 'Educator Observations' },
];

export function GlobalSearchBar({
  placeholder = 'Search learners, activities, notes, reports…',
  ariaLabel = 'Search learners, activities, notes, and reports',
  value,
  onValueChange,
  onSelectResult,
}: GlobalSearchBarProps) {
  const [internalQuery, setInternalQuery] = useState('');
  const query = value !== undefined ? value : internalQuery;
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const requestIdRef = useRef(0);

  function setQuery(next: string) {
    if (value === undefined) {
      setInternalQuery(next);
    }
    onValueChange?.(next);
  }

  const flatItems = useMemo<SearchResultItem[]>(() => {
    if (!results) return [];
    return [
      ...results.groups.learners,
      ...results.groups.activities,
      ...results.groups.reports,
      ...results.groups.notes,
    ];
  }, [results]);

  // Global keyboard shortcuts: Cmd/Ctrl+K or '/' focuses the search input
  useEffect(() => {
    function handleGlobalKeyDown(e: globalThis.KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Outside click closes dropdown
  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  // Debounced scoped search with AbortController & generation guard
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      requestIdRef.current += 1;
      setResults(null);
      setIsLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }

    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      searchService
        .search(trimmed, 6, controller.signal)
        .then((res) => {
          if (requestId !== requestIdRef.current) return;
          setResults(res);
          setActiveIndex(res.total > 0 ? 0 : -1);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || requestId !== requestIdRef.current) return;
          setError(err instanceof Error ? err.message : 'Unable to search right now.');
          setResults(null);
        })
        .finally(() => {
          if (requestId === requestIdRef.current) {
            setIsLoading(false);
          }
        });
    }, clientConfig.searchDebounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleClear() {
    setQuery('');
    setResults(null);
    setError(null);
    setIsOpen(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  }

  function handleSelect(item: SearchResultItem) {
    setIsOpen(false);
    setActiveIndex(-1);
    onSelectResult(item);
  }

  function handleInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (isOpen) {
        setIsOpen(false);
      } else if (query) {
        handleClear();
      } else {
        inputRef.current?.blur();
      }
      return;
    }
    if (!isOpen || flatItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
    } else if (
      e.key === 'Enter' &&
      !isLoading &&
      results !== null &&
      results.query === query.trim() &&
      activeIndex >= 0 &&
      flatItems[activeIndex]
    ) {
      e.preventDefault();
      handleSelect(flatItems[activeIndex]);
    }
  }

  const showDropdown = isOpen && query.trim().length > 0;
  const hasRenderedOptions = showDropdown && !isLoading && !error && flatItems.length > 0;
  const activeOptionId =
    hasRenderedOptions && activeIndex >= 0 && activeIndex < flatItems.length
      ? `ms-search-option-${activeIndex}`
      : undefined;

  useEffect(() => {
    if (!hasRenderedOptions || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, hasRenderedOptions]);

  optionRefs.current = [];
  let runningIdx = 0;

  return (
    <div className="ms-global-search" ref={containerRef}>
      <div className="ms-topbar-search">
        <svg
          className="ms-topbar-search-icon"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls="ms-global-search-listbox"
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          className="ms-topbar-search-input ms-topbar-search-input--with-clear"
          placeholder={placeholder}
          value={query}
          onFocus={() => {
            if (query.trim().length > 0) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim()) setIsOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
        />
        {query.length > 0 ? (
          <button
            type="button"
            className="ms-search-clear-btn"
            aria-label="Clear search"
            onClick={handleClear}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        ) : (
          <kbd className="ms-search-kbd" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div
          id="ms-global-search-listbox"
          className="ms-search-dropdown"
          role="listbox"
          aria-label="Search results"
        >
          {isLoading && (
            <div className="ms-search-status" role="status">
              Searching…
            </div>
          )}

          {!isLoading && error && (
            <div className="ms-search-status ms-search-status--error" role="alert">
              {error}
            </div>
          )}

          {!isLoading && !error && results && results.total === 0 && (
            <div className="ms-search-status" role="status">
              No matching learners, activities, notes, or reports for &ldquo;{results.query}&rdquo;.
            </div>
          )}

          {!isLoading && !error && results && results.total > 0 && (
            <div className="ms-search-groups">
              {GROUP_LABELS.map(({ key, label }) => {
                const items = results.groups[key];
                if (items.length === 0) return null;
                return (
                  <div key={key} className="ms-search-group">
                    <div className="ms-search-group-label">{label}</div>
                    {items.map((item) => {
                      const idx = runningIdx++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={item.id}
                          id={`ms-search-option-${idx}`}
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`ms-search-result ${isActive ? 'ms-search-result--active' : ''}`}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => handleSelect(item)}
                        >
                          <span className="ms-search-result-title">{item.title}</span>
                          <span className="ms-search-result-sub">{item.subtitle}</span>
                          {item.meta && <span className="ms-search-result-meta">{item.meta}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
