import { useCallback, useEffect, useRef } from 'react';

export function useSecretTap(onTrigger: () => void, requiredTaps = 5, resetMs = 2500): () => void {
  const countRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return useCallback(() => {
    countRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    if (countRef.current >= requiredTaps) {
      countRef.current = 0;
      timerRef.current = null;
      onTrigger();
      return;
    }

    timerRef.current = window.setTimeout(() => {
      countRef.current = 0;
      timerRef.current = null;
    }, resetMs);
  }, [onTrigger, requiredTaps, resetMs]);
}
