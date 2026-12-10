import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import * as Native from "./native";

/** The visited list. Saved on the device, shared with the widget and synced through iCloud. */
export function useVisited() {
  const [visited, setVisitedState] = useState<ReadonlySet<string>>(() => new Set(Native.getVisited()));

  useEffect(() => {
    // Another device changed the list.
    return Native.onVisitedChange((codes) => setVisitedState(new Set(codes)));
  }, []);

  const toggle = useCallback((code: string, value: boolean) => {
    Native.setVisited(code, value);
    setVisitedState((current) => {
      const next = new Set(current);
      if (value) next.add(code);
      else next.delete(code);
      return next;
    });
  }, []);

  return { visited, toggle };
}

export type Entitlement = Native.Status & {
  /** The widget works right now: unlocked for good, or inside the free trial. */
  active: boolean;
  /** The free trial was started and has ended. */
  trialEnded: boolean;
};

export function useEntitlement(): Entitlement {
  const [status, setStatus] = useState<Native.Status>(() => Native.getStatus());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => {
      setNow(Date.now());
      Native.refreshStatus().then(setStatus, () => {});
    };
    refresh();
    const unsubscribe = Native.onStatusChange((next) => {
      setNow(Date.now());
      setStatus(next);
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, []);

  // Re-render at the moment the trial ends, if the app is open then.
  useEffect(() => {
    const remaining = status.entitledUntil - Date.now();
    if (remaining <= 0 || remaining > 7 * 86_400_000) return;
    const timer = setTimeout(() => setNow(Date.now()), remaining + 500);
    return () => clearTimeout(timer);
  }, [status.entitledUntil]);

  return {
    ...status,
    active: status.entitledUntil > now,
    trialEnded: !status.owned && status.trialEndsAt > 0 && status.trialEndsAt <= now,
  };
}
