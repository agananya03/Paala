// Decides whether the intro on `/` runs the three.js scene or the static poster.
// Real users are farmers' families on cheap Android phones, so we only pay for WebGL
// when the device can clearly afford it.

export type IntroMode = "3d" | "lite3d" | "static";

export interface IntroEnv {
  /** A WebGL context could be created without a major-performance caveat (no software rendering). */
  webgl: boolean;
  /** `prefers-reduced-motion: reduce` */
  reducedMotion: boolean;
  /** Data Saver / `navigator.connection.saveData` */
  saveData: boolean;
  /** `navigator.hardwareConcurrency` (undefined if the browser hides it) */
  cores?: number;
  /** `navigator.deviceMemory` in GB (Chrome/Android only; undefined elsewhere) */
  memoryGb?: number;
  /** Viewport narrower than 768 px (phone layout) */
  narrow: boolean;
}

export function chooseIntroMode(env: IntroEnv): IntroMode {
  if (!env.webgl || env.reducedMotion || env.saveData) return "static";
  // TODO(human): tune which phones get 3D. The default below is a working guess; adjust it
  // (and the "cheap Android phone" / "capable phone" tests in tests/intro.test.tsx) to match
  // the handsets your test farmers actually use.
  const lowMemory = env.memoryGb !== undefined && env.memoryGb <= 2;
  const fewCores = env.cores !== undefined && env.cores <= 4;
  if (lowMemory || (env.narrow && fewCores)) return "static";
  return env.narrow ? "lite3d" : "3d";
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const opts = { failIfMajorPerformanceCaveat: true } as WebGLContextAttributes;
    const gl = (canvas.getContext("webgl2", opts) ?? canvas.getContext("webgl", opts)) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Reads the browser environment. Call only on the client. */
export function readIntroEnv(): IntroEnv {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    webgl: hasWebGL(),
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    saveData: nav.connection?.saveData === true,
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory,
    narrow: window.innerWidth < 768,
  };
}

/** Optional override for demos and screenshots: `/?intro=static` or `/?intro=3d`. */
export function introModeOverride(search: string): IntroMode | null {
  const value = new URLSearchParams(search).get("intro");
  return value === "static" || value === "3d" || value === "lite3d" ? value : null;
}
