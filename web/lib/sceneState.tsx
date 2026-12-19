"use client";

// Shared state for the site-wide 3D night field (SiteBackdrop in the root layout).
// Pages say how much frost to show (from their data); the intro pauses the backdrop while it plays.
// The default context is a no-op so components still render in tests without the provider.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface SceneState {
  frost: number | null;
  setFrost: (frost: number | null) => void;
  introActive: boolean;
  setIntroActive: (active: boolean) => void;
}

const noop = () => {};
const SceneContext = createContext<SceneState>({ frost: null, setFrost: noop, introActive: false, setIntroActive: noop });

export function SceneProvider({ children }: { children: ReactNode }) {
  const [frost, setFrost] = useState<number | null>(null);
  const [introActive, setIntroActive] = useState(false);
  const value = useMemo(() => ({ frost, setFrost, introActive, setIntroActive }), [frost, introActive]);
  return <SceneContext.Provider value={value}>{children}</SceneContext.Provider>;
}

export function useSceneState(): SceneState {
  return useContext(SceneContext);
}

/** Show this much frost (0 … 1) in the backdrop while the calling component is mounted; null = page default. */
export function useSceneFrost(frost: number | null) {
  const { setFrost } = useContext(SceneContext);
  useEffect(() => {
    setFrost(frost);
    return () => setFrost(null);
  }, [frost, setFrost]);
}
