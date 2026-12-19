"use client";

// When does the intro play?
// - Opening the site (a full page load of `/`): always.
// - Coming back to `/` from inside the app (e.g. header logo from /setup) after the intro was
//   finished or skipped in this tab: start straight at the home content.
// - "Replay intro" on the home page brings it back.

import { useCallback, useLayoutEffect, useRef, useState } from "react";

const KEY = "paala.introSeen";
let appHasHydrated = false;

export function markIntroSeen() {
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // storage blocked: the intro just plays again next time
  }
}

function introSeenThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function useIntroGate() {
  const [hidden, setHidden] = useState(false);
  const decided = useRef(false);

  // Layout effect: on client-side navigation the intro is removed before the first paint.
  useLayoutEffect(() => {
    if (decided.current) return; // StrictMode re-runs effects; decide once per mount
    decided.current = true;
    const isFullPageLoad = !appHasHydrated;
    appHasHydrated = true;
    if (!isFullPageLoad && introSeenThisSession()) setHidden(true);
  }, []);

  const replay = useCallback(() => {
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      // ignore
    }
    setHidden(false);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  }, []);

  return { hidden, replay, markSeen: markIntroSeen };
}
