"use client";

// Scroll-driven intro on `/`: a sticky full-screen frame inside a 4-screen-tall section.
// Native scrolling drives the story (no scroll-jacking), so touch, keyboard and the Skip
// button all behave normally. three.js is imported only after the device check passes.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useLanguage, type MessageKey } from "../../lib/i18n";
import { useSceneState } from "../../lib/sceneState";
import { chooseIntroMode, introModeOverride, readIntroEnv, type IntroMode } from "../../lib/introCapability";
import { INTRO_BEATS, beatOpacity, clamp01, introStateAt, smoothstep, type IntroBeatId } from "../../lib/introTimeline";
import { IntroTitle, IntroTopBar } from "./IntroChrome";
import IntroPoster from "./IntroPoster";
import type { FrostScene } from "./frostScene";

type Mode = "pending" | IntroMode;

const BEAT_TEXT: Partial<Record<IntroBeatId, MessageKey>> = {
  district: "introBeatDistrict",
  field: "introBeatField",
  action: "introBeatAction",
  frost: "introBeatFrost",
};

/** Quantise progress so the HUD re-renders at most ~600 times across the whole intro. */
const STEPS = 600;

export default function FrostIntro({ onSeen }: { onSeen: () => void }) {
  const { t, lang } = useLanguage();
  const [mode, setMode] = useState<Mode>("pending");
  const [step, setStep] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leaderRef = useRef<HTMLDivElement>(null);
  const seenRef = useRef(false);
  const { setIntroActive } = useSceneState();

  const markSeen = useCallback(() => {
    if (seenRef.current) return;
    seenRef.current = true;
    onSeen();
  }, [onSeen]);

  const skip = useCallback(() => {
    markSeen();
    const home = document.getElementById("home");
    home?.scrollIntoView({ block: "start" });
    document.getElementById("home-heading")?.focus({ preventScroll: true });
  }, [markSeen]);

  // Pick 3D / lite 3D / static once on the client.
  useEffect(() => {
    const override = introModeOverride(window.location.search);
    setMode(override ?? chooseIntroMode(readIntroEnv()));
  }, []);

  // 3D: lazy-load the scene and drive it from the scroll position.
  useEffect(() => {
    if (mode !== "3d" && mode !== "lite3d") return;
    const section = sectionRef.current;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!section || !frame || !canvas) return;

    let scene: FrostScene | null = null;
    let disposed = false;
    let raf = 0;
    let visible = true;
    let lastStep = -1;
    let covering: boolean | null = null;
    const reportCovering = (next: boolean) => {
      if (next === covering) return;
      covering = next;
      setIntroActive(next); // pause the site-wide backdrop while the intro covers it
    };
    const t0 = performance.now();
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const progressNow = () => {
      const rect = section.getBoundingClientRect();
      const total = rect.height - frame.clientHeight;
      return total > 0 ? clamp01(-rect.top / total) : 0;
    };
    let smooth = progressNow();

    const tick = (now: number) => {
      raf = 0;
      const target = progressNow();
      smooth += (target - smooth) * 0.09;
      if (Math.abs(target - smooth) < 0.0004) smooth = target;
      const state = introStateAt(smooth);

      const nextStep = Math.round(smooth * STEPS);
      if (nextStep !== lastStep) {
        lastStep = nextStep;
        setStep(nextStep);
      }
      if (smooth > 0.97) markSeen();
      // From the fade-out onward the site backdrop must already be running underneath.
      reportCovering(smooth < 0.86);

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      if (scene) {
        const hero = scene.render({
          p: smooth,
          frost: state.frost,
          time: (now - t0) / 1000,
          pointerX: pointer.x,
          pointerY: pointer.y,
        });
        const leader = leaderRef.current;
        if (leader) {
          const show = hero.onScreen ? beatOpacity(smooth, 0.27, 0.72, 0.04) : 0;
          leader.style.opacity = String(show);
          leader.style.transform = `translate3d(${(hero.x * frame.clientWidth).toFixed(1)}px, ${(hero.y * frame.clientHeight).toFixed(1)}px, 0)`;
          leader.dataset.side = hero.x > 0.55 ? "left" : "right";
        }
      }
      if (visible) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(tick);
    };

    const resize = () => scene?.resize(frame.clientWidth, frame.clientHeight);
    const ro = new ResizeObserver(resize);
    ro.observe(frame);

    // Stop rendering once the intro is scrolled away (saves battery on the home page).
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) reportCovering(false);
      if (visible) kick();
    });
    io.observe(section);

    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    const finePointer = window.matchMedia?.("(pointer: fine)").matches;
    if (finePointer) window.addEventListener("pointermove", onPointer, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
      setMode("static");
    };
    canvas.addEventListener("webglcontextlost", onLost);

    import("./frostScene")
      .then(({ createFrostScene }) => {
        if (disposed) return;
        scene = createFrostScene(canvas, { lite: mode === "lite3d" });
        resize();
        kick();
        requestAnimationFrame(() => !disposed && setSceneReady(true));
      })
      .catch(() => {
        if (!disposed) setMode("static");
      });
    kick();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      scene?.dispose();
      scene = null;
      setIntroActive(false);
    };
  }, [mode, markSeen, setIntroActive]);

  if (mode === "static") {
    return (
      <section data-lang={lang} aria-label={t("brand")} className="intro-bleed -mt-6 mb-10 bg-[#050914]">
        <IntroPoster onSkip={skip} />
      </section>
    );
  }

  const animated = mode === "3d" || mode === "lite3d";
  const p = step / STEPS;
  const state = introStateAt(p);
  const hudOpacity = 1 - state.wipe;
  const thermo = clamp01((8 - state.canopy) / 9); // +8 °C → 0, −1 °C → 1
  const freezing = state.canopy <= 0;

  return (
    <section
      ref={sectionRef}
      data-lang={lang}
      aria-label={t("brand")}
      className={`intro-bleed relative -mt-6 mb-10 text-white ${animated ? "intro-track" : "bg-[#050914]"}`}
    >
      {/* Screen readers get the whole story at once; the animated copy below is aria-hidden. */}
      <div className="sr-only">
        <p>{t("introTitleSub")}</p>
        <p>{t("introBeatDistrict")}</p>
        <p>{t("introBeatField")}</p>
        <p>{t("introBeatAction")}</p>
        <p>{t("introDemoNight")}</p>
        <p>{t("footerDisclaimer")}</p>
      </div>

      <div ref={frameRef} className="intro-frame sticky top-0 overflow-hidden">
        {/* Scene layers fade out at the end to reveal the same night field behind the whole site. */}
        <div className="absolute inset-0" style={{ opacity: 1 - state.wipe }}>
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(120% 70% at 30% 100%, #2a3d63 0%, #0d1830 45%, #050914 100%), #050914",
          }}
        />
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t("introSceneLabel")}
          className="absolute inset-0 h-full w-full transition-opacity duration-1000"
          style={{ opacity: sceneReady ? 1 : 0 }}
        />

        {/* Scrims keep the story text and HUD readable over a bright frosty scene. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[55%]"
          style={{ background: "linear-gradient(to bottom, rgba(5,9,20,0.75), rgba(5,9,20,0.35) 55%, transparent)" }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%]"
          style={{ background: "linear-gradient(to top, rgba(5,9,20,0.6), transparent)" }}
        />
        {/* Leader line from the hero field to its label (positioned every frame). */}
        <div
          ref={leaderRef}
          aria-hidden="true"
          data-side="right"
          className="intro-leader pointer-events-none absolute left-0 top-0 opacity-0"
        >
          <span className="intro-leader-dot" />
          <span className="intro-leader-line" />
          <span className="intro-leader-label font-mono text-[10px] uppercase tracking-[0.16em] hud-track sm:text-[11px]">
            <span className="block text-[#a8e1ff]">{t("introFieldLabel")}</span>
            <span className="block text-white/70">52 DAS · {state.canopyLabel}</span>
          </span>
        </div>

        </div>

        <div className="relative z-10 flex h-full flex-col px-5 pb-6 pt-5 sm:px-10 sm:pb-8" style={{ opacity: hudOpacity }}>
          <IntroTopBar onSkip={skip} />

          {/* Story beats */}
          <div className="relative mt-8 flex-1 sm:mt-12" aria-hidden="true">
            <div className="absolute inset-x-0 top-0" style={beatStyle(p, "title")}>
              <IntroTitle />
            </div>
            {INTRO_BEATS.filter((b) => BEAT_TEXT[b.id]).map((b) => (
              <p
                key={b.id}
                className={`absolute inset-x-0 top-0 max-w-3xl text-2xl font-semibold leading-snug sm:text-4xl sm:leading-tight md:text-5xl md:leading-tight ${
                  b.id === "action" ? "text-[#f7da55]" : b.id === "frost" ? "text-[#dff3ff]" : "text-white"
                }`}
                style={beatStyle(p, b.id)}
              >
                {t(BEAT_TEXT[b.id]!)}
                {b.id === "frost" && (
                  <span className="mt-4 block text-sm font-normal text-[#a8e1ff] sm:text-lg">
                    {t("introDemoNight")}
                  </span>
                )}
              </p>
            ))}
          </div>

          {/* HUD readout */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between" aria-hidden="true">
            <div
              className="w-full max-w-xs rounded-2xl bg-black/25 p-4 ring-1 ring-white/10 backdrop-blur-sm transition-opacity duration-500"
              style={{ opacity: p < 0.14 ? 0 : 1 }}
            >
              <div className="flex justify-between gap-6 font-mono text-[10px] uppercase tracking-[0.18em] hud-track text-white/60">
                <span>{t("introFieldTime")}</span>
                <span>{t("canopyTemp")}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-6 font-mono tabular-nums">
                <span className="text-2xl text-white sm:text-3xl">{state.clock}</span>
                <span className={`text-2xl sm:text-3xl ${freezing ? "text-[#a8e1ff]" : "text-[#f2c230]"}`}>
                  {state.canopyLabel}
                </span>
              </div>
              <div className="relative mt-3 h-1.5 rounded-full bg-white/10">
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${thermo * 100}%`, background: "linear-gradient(90deg, #f2c230, #a8e1ff)" }}
                />
                <div className="absolute -top-1 h-3.5 w-px bg-white/80" style={{ left: `${(8 / 9) * 100}%` }} />
                <span
                  className="absolute -top-5 -translate-x-1/2 font-mono text-[9px] text-white/70"
                  style={{ left: `${(8 / 9) * 100}%` }}
                >
                  0°
                </span>
              </div>
            </div>
            <p className="max-w-xs text-xs leading-5 text-white/70 sm:text-right">{t("footerDisclaimer")}</p>
          </div>

          <div
            className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center font-mono text-[11px] uppercase tracking-[0.25em] hud-track text-white/70 sm:bottom-10"
            style={{ opacity: animated ? 1 - smoothstep(0.01, 0.05, p) : 1 }}
            aria-hidden="true"
          >
            <span className="intro-scroll-hint">{t("introScroll")} ↓</span>
          </div>
        </div>

        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 px-6 text-center"
          style={{ opacity: smoothstep(0.92, 0.98, p), pointerEvents: p > 0.92 ? "auto" : "none" }}
          aria-hidden={p > 0.92 ? undefined : true}
        >
          <p className="font-mono text-xs uppercase tracking-[0.3em] hud-track text-[#a8e1ff]">❄ {t("introKicker")}</p>
          <p className="text-6xl font-bold tracking-tight text-white sm:text-8xl">{t("brand")}</p>
          <button
            type="button"
            onClick={skip}
            tabIndex={p > 0.92 ? 0 : -1}
            className="rounded-xl bg-white px-6 py-3 font-semibold text-emerald-900 shadow hover:bg-lime-50"
          >
            {t("introEnter")} ↓
          </button>
          <p className="max-w-sm text-xs leading-5 text-white/75">{t("footerDisclaimer")}</p>
        </div>
      </div>
    </section>
  );
}

function beatStyle(p: number, id: IntroBeatId): CSSProperties {
  const beat = INTRO_BEATS.find((b) => b.id === id)!;
  const o = beatOpacity(p, beat.from, beat.to, 0.035);
  return {
    opacity: o,
    transform: `translate3d(0, ${((1 - o) * 18).toFixed(1)}px, 0)`,
    filter: o < 1 ? `blur(${((1 - o) * 6).toFixed(1)}px)` : undefined,
    pointerEvents: "none",
  };
}
