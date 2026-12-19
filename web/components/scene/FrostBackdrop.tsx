"use client";

// Ambient version of the intro's 3D night field, used behind page headers and the Tonight panel.
// Fills its (position: relative) parent. Same device check as the intro: three.js is only
// downloaded when the device can afford it; otherwise a static dotted-field layer is shown.
// Renders at ~30 fps and stops when scrolled off screen.

import { useEffect, useRef, useState } from "react";
import { chooseIntroMode, introModeOverride, readIntroEnv, type IntroMode } from "../../lib/introCapability";
import type { FrostScene } from "../intro/frostScene";

export interface FrostBackdropProps {
  /** Camera position along the intro's rail (0 = wide view … 0.86 = among the flowers). */
  p: number;
  /** Frost on the flowers, 0 … 1. Changes ease in smoothly. */
  frost: number;
  /** Accessible description of the scene. */
  label: string;
  /** Extra camera travel (in p) as the page scrolls from top to ~1500 px. */
  scrollParallax?: number;
  /** Move the subject right on wide frames (fraction of width). */
  subjectOffsetX?: number;
  /** Move the subject up (fraction of height). */
  subjectOffsetY?: number;
  /** Stop rendering (e.g. while the intro covers the screen). */
  paused?: boolean;
}

const FRAME_MS = 1000 / 30;

export default function FrostBackdrop({
  p,
  frost,
  label,
  scrollParallax = 0,
  subjectOffsetX = 0.22,
  subjectOffsetY = 0,
  paused = false,
}: FrostBackdropProps) {
  const [mode, setMode] = useState<IntroMode | "pending">("pending");
  const [ready, setReady] = useState(false);
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const target = useRef({ p, frost, scrollParallax, paused });
  target.current = { p, frost, scrollParallax, paused };
  const kickRef = useRef<() => void>(() => {});

  // Resume the loop when un-paused.
  useEffect(() => {
    if (!paused) kickRef.current();
  }, [paused]);

  useEffect(() => {
    const override = introModeOverride(window.location.search);
    setMode(override ?? chooseIntroMode(readIntroEnv()));
  }, []);

  useEffect(() => {
    if (mode !== "3d" && mode !== "lite3d") return;
    const holder = holderRef.current;
    const canvas = canvasRef.current;
    if (!holder || !canvas) return;

    let scene: FrostScene | null = null;
    let disposed = false;
    let raf = 0;
    let visible = true;
    let last = 0;
    const t0 = performance.now();
    let frost = target.current.frost;
    let camP = target.current.p;

    const tick = (now: number) => {
      raf = 0;
      if (target.current.paused) return;
      if (scene && now - last >= FRAME_MS) {
        last = now;
        frost += (target.current.frost - frost) * 0.06;
        // Camera glides to a new station when the page (and so `p`) changes.
        const scrollT = Math.min(window.scrollY / 1500, 1);
        camP += (target.current.p + scrollT * target.current.scrollParallax - camP) * 0.05;
        const time = (now - t0) / 1000;
        scene.render({
          p: camP,
          frost,
          time,
          // slow drift so the scene feels alive without any input
          pointerX: Math.sin(time * 0.12) * 1.4,
          pointerY: Math.cos(time * 0.09) * 0.5,
        });
      }
      if (visible && !disposed) raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf && !disposed) raf = requestAnimationFrame(tick);
    };
    kickRef.current = kick;

    const resize = () => scene?.resize(holder.clientWidth, holder.clientHeight);
    const ro = new ResizeObserver(resize);
    ro.observe(holder);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
    });
    io.observe(holder);

    const onLost = (e: Event) => {
      e.preventDefault();
      setMode("static");
    };
    canvas.addEventListener("webglcontextlost", onLost);

    import("../intro/frostScene")
      .then(({ createFrostScene }) => {
        if (disposed) return;
        scene = createFrostScene(canvas, { lite: mode === "lite3d", subjectOffsetX, subjectOffsetY });
        resize();
        kick();
        requestAnimationFrame(() => !disposed && setReady(true));
      })
      .catch(() => {
        if (!disposed) setMode("static");
      });

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      scene?.dispose();
      scene = null;
    };
  }, [mode]);

  const animated = mode === "3d" || mode === "lite3d";

  return (
    <div ref={holderRef} className="pointer-events-none absolute inset-0">
      {/* Static layer: dotted mustard rows fading into the night (also the backdrop while 3D loads). */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 opacity-60"
        style={{
          backgroundImage:
            "radial-gradient(circle, #f2c230 1.3px, transparent 1.8px), radial-gradient(circle, #a8e1ff 1px, transparent 1.5px)",
          backgroundSize: "16px 12px, 23px 17px",
          backgroundPosition: "0 0, 7px 5px",
          maskImage: "linear-gradient(to top, black, transparent)",
          WebkitMaskImage: "linear-gradient(to top, black, transparent)",
        }}
      />
      {animated && (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className="absolute inset-0 h-full w-full transition-opacity duration-1000"
          style={{ opacity: ready ? 1 : 0 }}
        />
      )}
    </div>
  );
}
