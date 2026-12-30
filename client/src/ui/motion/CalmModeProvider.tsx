import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const GLOBAL_CALM_STORAGE_KEY = 'ms_classroom_calm_mode';
const LEARNER_CALM_STORAGE_PREFIX = 'ms_calm_mode_learner:';

export interface CalmModeContextValue {
  /** Authoritative global Calm Mode state across educator and learner views. */
  isCalmMode: boolean;
  /** Currently active learner ID when in a learner session or student home. */
  activeLearnerId: string | null;
  /** Toggle Calm Mode immediately without reloading or resetting session state. */
  toggleCalmMode: () => void;
  /** Explicitly set Calm Mode on or off. */
  setCalmMode: (enabled: boolean) => void;
  /** Bind Calm Mode persistence to a specific learner session (or null for educator workspace). */
  setActiveLearnerId: (learnerId: string | null) => void;
}

const DEFAULT_CALM_CONTEXT: CalmModeContextValue = {
  isCalmMode: false,
  activeLearnerId: null,
  toggleCalmMode: () => {},
  setCalmMode: () => {},
  setActiveLearnerId: () => {},
};

const CalmModeContext = createContext<CalmModeContextValue>(DEFAULT_CALM_CONTEXT);

function readStoredFlag(key: string): boolean | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

function writeStoredFlag(key: string, value: boolean): void {
  try {
    globalThis.localStorage?.setItem(key, String(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function CalmModeProvider({ children }: { children: ReactNode }) {
  const [activeLearnerId, setActiveLearnerIdState] = useState<string | null>(null);
  const [isCalmMode, setIsCalmMode] = useState<boolean>(() => {
    return readStoredFlag(GLOBAL_CALM_STORAGE_KEY) === true;
  });

  // When entering a specific learner context, restore that learner's persisted Calm Mode preference
  // if set, otherwise inherit the current global Calm Mode toggle state.
  const setActiveLearnerId = useCallback((learnerId: string | null) => {
    setActiveLearnerIdState(learnerId);
    if (learnerId) {
      const learnerSaved = readStoredFlag(`${LEARNER_CALM_STORAGE_PREFIX}${learnerId}`);
      if (learnerSaved !== null) {
        setIsCalmMode(learnerSaved);
      }
    } else {
      const globalSaved = readStoredFlag(GLOBAL_CALM_STORAGE_KEY);
      if (globalSaved !== null) {
        setIsCalmMode(globalSaved);
      }
    }
  }, []);

  const setCalmMode = useCallback(
    (enabled: boolean) => {
      setIsCalmMode(enabled);
      writeStoredFlag(GLOBAL_CALM_STORAGE_KEY, enabled);
      if (activeLearnerId) {
        writeStoredFlag(`${LEARNER_CALM_STORAGE_PREFIX}${activeLearnerId}`, enabled);
      }
    },
    [activeLearnerId],
  );

  const toggleCalmMode = useCallback(() => {
    setIsCalmMode((prev) => {
      const next = !prev;
      writeStoredFlag(GLOBAL_CALM_STORAGE_KEY, next);
      if (activeLearnerId) {
        writeStoredFlag(`${LEARNER_CALM_STORAGE_PREFIX}${activeLearnerId}`, next);
      }
      return next;
    });
  }, [activeLearnerId]);

  // Synchronise a single root attribute for CSS presentation rules without scattered DOM edits.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.calmMode = isCalmMode ? 'true' : 'false';
    return () => {
      delete document.documentElement.dataset.calmMode;
    };
  }, [isCalmMode]);

  const value = useMemo<CalmModeContextValue>(
    () => ({
      isCalmMode,
      activeLearnerId,
      toggleCalmMode,
      setCalmMode,
      setActiveLearnerId,
    }),
    [isCalmMode, activeLearnerId, toggleCalmMode, setCalmMode, setActiveLearnerId],
  );

  return <CalmModeContext.Provider value={value}>{children}</CalmModeContext.Provider>;
}

export function useCalmMode(): CalmModeContextValue {
  return useContext(CalmModeContext);
}
