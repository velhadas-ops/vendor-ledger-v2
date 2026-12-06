import { useEffect, useState } from "react";

const PREFIX = "vendor-ledger-v2:ui:";

export function useSessionState<T>(key: string, initialValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => {
    if (typeof window === "undefined") return initialValue;
    try {
      const raw = sessionStorage.getItem(PREFIX + key);
      if (raw == null) return initialValue;
      return JSON.parse(raw) as T;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      sessionStorage.setItem(PREFIX + key, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors.
    }
  }, [key, state]);

  return [state, setState];
}
