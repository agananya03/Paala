// Scroll timeline for the 3D intro on `/`.
// Pure functions of scroll progress p ∈ [0, 1] so the HUD, the 3D scene and the tests agree.

/**
 * Canopy temperature keyframes (°C) by hours after 17:00, taken from the mock model output
 * (`mocks/model-output-live.json`, flowering mustard): 18:00 → 6.9 °C … 04:00 → −0.3 °C, 05:00 → −0.9 °C.
 * 17:00 is extrapolated from the 18:00–20:00 cooling rate.
 */
export const CANOPY_KEYFRAMES: ReadonlyArray<readonly [hoursAfter5pm: number, celsius: number]> = [
  [0, 8.0],
  [1, 6.9],
  [2, 5.5],
  [3, 4.3],
  [4, 3.6],
  [5, 2.8],
  [6, 2.0],
  [7, 1.9],
  [8, 0.7],
  [9, 0.2],
  [10, 0.2],
  [11, -0.3],
  [12, -0.9],
];

/** Scroll window over which the field clock runs from 17:00 to 05:00. */
export const CLOCK_START_P = 0.26;
export const CLOCK_END_P = 0.8;
export const NIGHT_HOURS = 12;

export type IntroBeatId = "title" | "district" | "field" | "action" | "frost" | "enter";

/** Each story beat is visible between `from` and `to` (scroll progress). */
export const INTRO_BEATS: ReadonlyArray<{ id: IntroBeatId; from: number; to: number }> = [
  { id: "title", from: 0, to: 0.12 },
  { id: "district", from: 0.12, to: 0.26 },
  { id: "field", from: 0.26, to: 0.46 },
  { id: "action", from: 0.46, to: 0.66 },
  { id: "frost", from: 0.68, to: 0.88 },
  { id: "enter", from: 0.9, to: 1.01 },
];

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Hours after 17:00 shown on the HUD clock for scroll progress p (0 … 12). */
export function nightHoursAt(p: number): number {
  return clamp01((p - CLOCK_START_P) / (CLOCK_END_P - CLOCK_START_P)) * NIGHT_HOURS;
}

/** "HH:MM" field clock, snapped to 10-minute steps so the digits don't flicker. */
export function clockLabel(hoursAfter5pm: number): string {
  const totalMinutes = Math.round((hoursAfter5pm * 60) / 10) * 10 + 17 * 60;
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Canopy temperature (°C) at a given number of hours after 17:00, interpolated between keyframes. */
export function canopyTempAt(hoursAfter5pm: number): number {
  const frames = CANOPY_KEYFRAMES;
  if (hoursAfter5pm <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i++) {
    const [h1, t1] = frames[i];
    if (hoursAfter5pm <= h1) {
      const [h0, t0] = frames[i - 1];
      const f = (hoursAfter5pm - h0) / (h1 - h0);
      return t0 + (t1 - t0) * f;
    }
  }
  return frames[frames.length - 1][1];
}

/** "+3.6 °C" / "−0.3 °C" with a true minus sign. */
export function formatCelsius(t: number): string {
  const rounded = Math.round(t * 10) / 10;
  const value = Math.abs(rounded).toFixed(1);
  if (rounded === 0) return `0.0 °C`;
  return `${rounded < 0 ? "−" : "+"}${value} °C`;
}

/** How much frost to draw (0 … 1). Starts around +0.5 °C and is full by −0.9 °C. */
export function frostAmount(canopyC: number): number {
  return clamp01((0.5 - canopyC) / 1.4);
}

/** Opacity of a beat: fades in and out over `fade` of scroll progress at each edge. */
export function beatOpacity(p: number, from: number, to: number, fade = 0.03): number {
  if (p < from || p > to) return 0;
  const fadeIn = from <= 0 ? 1 : smoothstep(from, from + fade, p);
  const fadeOut = to >= 1 ? 1 : 1 - smoothstep(to - fade, to, p);
  return Math.min(fadeIn, fadeOut);
}

/** Everything the HUD and scene need for one scroll position. */
export function introStateAt(p: number) {
  const hours = nightHoursAt(p);
  const canopy = canopyTempAt(hours);
  return {
    p,
    hours,
    clock: clockLabel(hours),
    canopy,
    canopyLabel: formatCelsius(canopy),
    frost: frostAmount(canopy),
    /** White frost-fog wipe into the home page. */
    wipe: smoothstep(0.88, 1, p),
  };
}
