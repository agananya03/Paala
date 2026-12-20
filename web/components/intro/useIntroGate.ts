"use client";

import { useCallback, useLayoutEffect, useState } from "react";

export function markIntroSeen() {
  try { window.sessionStorage.setItem("paala.introSeen", "1"); } catch { /* optional storage */ }
}

// Show the tour once per tab. Keep replay available after returning home.
export function useIntroGate() {
  const [hidden, setHidden] = useState(true);
  useLayoutEffect(() => {
    try {
      setHidden(window.sessionStorage.getItem("paala.introSeen") === "1" &&
        !new URLSearchParams(window.location.search).has("intro"));
    } catch { setHidden(false); }
  }, []);
  const replay = useCallback(() => {
    setHidden(false);
    requestAnimationFrame(() => document.querySelector(".intro-bleed")?.scrollIntoView?.());
  }, []);
  return { hidden, replay, markSeen: markIntroSeen };
}
