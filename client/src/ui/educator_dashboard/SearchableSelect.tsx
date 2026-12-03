import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { SelectOption } from './profileHelpers.js';

interface SearchableSelectProps {
  id: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  onChange: (value: string) => void;
}

export function SearchableSelect({
  id,
  value,
  options,
  placeholder = 'Select…',
  ariaLabel,
  disabled = false,
  className = '',
  onChange,
}: SearchableSelectProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = options.find((opt) => opt.value === value);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(selectedOption?.label ?? value);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const match = options.find((opt) => opt.value === value);
    setQuery(match?.label ?? value);
  }, [value, options]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        const match = options.find((opt) => opt.value === value);
        setQuery(match?.label ?? value);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value, options]);

  const trimmedQuery = query.trim().toLowerCase();
  const isShowingSelectedLabel = selectedOption !== undefined && query === selectedOption.label;
  const filtered =
    !isOpen || !trimmedQuery || isShowingSelectedLabel
      ? options
      : options.filter(
          (opt) =>
            opt.label.toLowerCase().includes(trimmedQuery) ||
            opt.value.toLowerCase().includes(trimmedQuery) ||
            (opt.keywords?.toLowerCase().includes(trimmedQuery) ?? false),
        );

  function selectOption(opt: SelectOption) {
    onChange(opt.value);
    setQuery(opt.label);
    setIsOpen(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(Math.max(0, filtered.length - 1));
      } else {
        setActiveIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
        );
      }
    } else if (e.key === 'Enter' && isOpen && filtered[activeIndex]) {
      e.preventDefault();
      selectOption(filtered[activeIndex]);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      const match = options.find((opt) => opt.value === value);
      setQuery(match?.label ?? value);
    }
  }

  return (
    <div ref={containerRef} className={`ms-combobox ${className}`}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && filtered[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        className="ms-input ms-combobox-input"
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => {
          if (!disabled) {
            setIsOpen(true);
            setActiveIndex(0);
          }
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setIsOpen(true);
          setActiveIndex(0);
          if (e.target.value.trim() === '') {
            onChange('');
          }
        }}
        onKeyDown={handleKeyDown}
      />
      <button
        type="button"
        className="ms-combobox-toggle"
        aria-label={`Toggle ${ariaLabel ?? 'options'}`}
        tabIndex={-1}
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setIsOpen((prev) => !prev);
            setActiveIndex(0);
          }
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isOpen && (
        <ul id={listboxId} role="listbox" className="ms-combobox-list">
          {filtered.length === 0 ? (
            <li className="ms-combobox-empty">No matching options</li>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <li
                  key={opt.value}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`ms-combobox-option ${isActive ? 'ms-combobox-option--active' : ''} ${
                    isSelected ? 'ms-combobox-option--selected' : ''
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(opt);
                  }}
                >
                  {opt.label}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
