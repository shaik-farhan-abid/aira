import { useState, useCallback, useRef, useEffect } from "react";

const DRAFT_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SAVE_DEBOUNCE_MS = 400;

interface StoredDraft<T> {
  value: T;
  savedAt: number;
}

function readStoredDraft<T extends object>(key: string): StoredDraft<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed._t || Date.now() - parsed._t > DRAFT_EXPIRY_MS) {
      localStorage.removeItem(key);
      return null;
    }
    const { _t, ...rest } = parsed;
    return { value: rest as T, savedAt: parsed._t as number };
  } catch {
    return null;
  }
}

function writeToStorage<T extends object>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ...value, _t: Date.now() }));
  } catch {}
}

export interface UseDraftReturn<T> {
  value: T;
  setValue: (action: T | ((prev: T) => T)) => void;
  overwrite: (newValue: T) => void;
  clearDraft: () => void;
  hasDraft: boolean;
  draftSavedAt: number | null;
}

export function useDraft<T extends object>(
  key: string,
  defaultValue: T
): UseDraftReturn<T> {
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const [meta] = useState<{ hasDraft: boolean; draftSavedAt: number | null }>(() => {
    const d = readStoredDraft<T>(key);
    return { hasDraft: d !== null, draftSavedAt: d?.savedAt ?? null };
  });

  const [value, setValueInternal] = useState<T>(() => {
    const d = readStoredDraft<T>(key);
    return d ? d.value : defaultValue;
  });

  useEffect(() => {
    return () => { clearTimeout(timerRef.current); };
  }, []);

  const setValue = useCallback(
    (action: T | ((prev: T) => T)) => {
      setValueInternal(prev => {
        const next = typeof action === "function" ? (action as (p: T) => T)(prev) : action;
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => writeToStorage(key, next), SAVE_DEBOUNCE_MS);
        return next;
      });
    },
    [key]
  );

  const overwrite = useCallback((newValue: T) => {
    clearTimeout(timerRef.current);
    setValueInternal(newValue);
  }, []);

  const clearDraft = useCallback(() => {
    clearTimeout(timerRef.current);
    localStorage.removeItem(key);
  }, [key]);

  return {
    value,
    setValue,
    overwrite,
    clearDraft,
    hasDraft: meta.hasDraft,
    draftSavedAt: meta.draftSavedAt,
  };
}
