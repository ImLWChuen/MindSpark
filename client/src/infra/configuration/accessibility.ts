export type ThemeMode = 'light' | 'dark' | 'high-contrast';
export type ColorBlindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'monochrome';
export type TextScale = '100' | '112' | '125';

export interface AccessibilitySettings {
  theme: ThemeMode;
  colorBlindMode: ColorBlindMode;
  reduceEpilepsy: boolean;
  textScale: TextScale;
  readingSpacing: boolean;
  strongFocus: boolean;
  muteInterfaceSounds: boolean;
}

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  theme: 'light',
  colorBlindMode: 'none',
  reduceEpilepsy: false,
  textScale: '100',
  readingSpacing: false,
  strongFocus: false,
  muteInterfaceSounds: false,
};

const STORAGE_KEY = 'mindspark_accessibility_settings';
const SVG_FILTER_ID = 'ms-accessibility-svg-filters';

function ensureColorBlindFilters(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SVG_FILTER_ID)) return;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('id', SVG_FILTER_ID);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.style.pointerEvents = 'none';

  svg.innerHTML = `
    <defs>
      <filter id="ms-cb-protanopia">
        <feColorMatrix type="matrix" values="
          0.567 0.433 0     0 0
          0.558 0.442 0     0 0
          0     0.242 0.758 0 0
          0     0     0     1 0" />
      </filter>
      <filter id="ms-cb-deuteranopia">
        <feColorMatrix type="matrix" values="
          0.625 0.375 0   0 0
          0.7   0.3   0   0 0
          0     0.3   0.7 0 0
          0     0     0   1 0" />
      </filter>
      <filter id="ms-cb-tritanopia">
        <feColorMatrix type="matrix" values="
          0.95 0.05  0     0 0
          0    0.433 0.567 0 0
          0    0.475 0.525 0 0
          0    0     0     1 0" />
      </filter>
    </defs>
  `;

  document.body?.appendChild(svg);
}

export function loadAccessibilitySettings(): AccessibilitySettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ACCESSIBILITY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AccessibilitySettings>;
    return {
      theme:
        parsed.theme === 'dark' || parsed.theme === 'high-contrast' || parsed.theme === 'light'
          ? parsed.theme
          : DEFAULT_ACCESSIBILITY_SETTINGS.theme,
      colorBlindMode:
        parsed.colorBlindMode === 'protanopia' ||
        parsed.colorBlindMode === 'deuteranopia' ||
        parsed.colorBlindMode === 'tritanopia' ||
        parsed.colorBlindMode === 'monochrome' ||
        parsed.colorBlindMode === 'none'
          ? parsed.colorBlindMode
          : DEFAULT_ACCESSIBILITY_SETTINGS.colorBlindMode,
      reduceEpilepsy: Boolean(parsed.reduceEpilepsy),
      textScale:
        parsed.textScale === '112' || parsed.textScale === '125' || parsed.textScale === '100'
          ? parsed.textScale
          : DEFAULT_ACCESSIBILITY_SETTINGS.textScale,
      readingSpacing: Boolean(parsed.readingSpacing),
      strongFocus: Boolean(parsed.strongFocus),
      muteInterfaceSounds: Boolean(parsed.muteInterfaceSounds),
    };
  } catch {
    return { ...DEFAULT_ACCESSIBILITY_SETTINGS };
  }
}

export function applyAccessibilitySettings(settings: AccessibilitySettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.colorBlind = settings.colorBlindMode;
  root.dataset.reduceEpilepsy = String(settings.reduceEpilepsy);
  root.dataset.textScale = settings.textScale;
  root.dataset.readingSpacing = String(settings.readingSpacing);
  root.dataset.strongFocus = String(settings.strongFocus);
  root.dataset.muteSounds = String(settings.muteInterfaceSounds);

  if (settings.colorBlindMode !== 'none' && settings.colorBlindMode !== 'monochrome') {
    ensureColorBlindFilters();
  }
}

export function saveAccessibilitySettings(settings: AccessibilitySettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors in restricted contexts
  }
  applyAccessibilitySettings(settings);
}
