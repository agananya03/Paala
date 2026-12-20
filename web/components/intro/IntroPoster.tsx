"use client";

// Static 2D version of the intro: no WebGL, no scroll animation.
// Used for reduced motion, missing WebGL, low-end phones and Data Saver.

import { useLanguage } from "../../lib/i18n";
import { canopyTempAt, clockLabel, formatCelsius } from "../../lib/introTimeline";
import { IntroTitle, IntroTopBar } from "./IntroChrome";

const VP = { x: 600, y: 430 }; // vanishing point
const ROWS = [478, 500, 532, 580, 650, 760, 930];
const COLS = [-1500, -900, -300, 300, 900, 1500, 2100, 2700];
const HERO = { row: 4, col: 3 };

function xAt(baseX: number, y: number) {
  return VP.x + (baseX - VP.x) * ((y - VP.y) / (800 - VP.y));
}

const QUADS = ROWS.slice(0, -1).flatMap((yTop, r) =>
  COLS.slice(0, -1).map((xBase, c) => {
    const yBot = ROWS[r + 1];
    const g = 6; // gap between plots (bund)
    const pts = [
      [xAt(xBase + g * 4, yTop) , yTop + 1],
      [xAt(COLS[c + 1] - g * 4, yTop), yTop + 1],
      [xAt(COLS[c + 1] - g * 4, yBot), yBot - 1],
      [xAt(xBase + g * 4, yBot), yBot - 1],
    ];
    return {
      key: `${r}-${c}`,
      points: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
      hero: r === HERO.row && c === HERO.col,
      wheat: (r * 7 + c * 3) % 5 === 0,
      cx: (xAt(xBase, (yTop + yBot) / 2) + xAt(COLS[c + 1], (yTop + yBot) / 2)) / 2,
      cy: (yTop + yBot) / 2,
    };
  }),
);

const STARS = Array.from({ length: 70 }, (_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.6789;
  return { x: (a - Math.floor(a)) * 1200, y: (b - Math.floor(b)) * 400, r: 0.6 + ((i * 7) % 5) * 0.25 };
});

const HERO_QUAD = QUADS.find((q) => q.hero)!;

export default function IntroPoster({ onSkip }: { onSkip: () => void }) {
  const { t } = useLanguage();
  const coldest = canopyTempAt(11);
  return (
    <div className="intro-min-frame relative overflow-hidden">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMax slice"
        role="img"
        aria-label={t("introSceneLabel")}
      >
        <defs>
          <linearGradient id="pz-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fffdf2" />
            <stop offset="0.45" stopColor="#c0e3df" />
            <stop offset="0.58" stopColor="#ffe9bb" />
          </linearGradient>
          <radialGradient id="pz-moon">
            <stop offset="0" stopColor="#fffdf1" stopOpacity="0.55" />
            <stop offset="1" stopColor="#9fb6ff" stopOpacity="0" />
          </radialGradient>
          <pattern id="pz-mustard" width="16" height="12" patternUnits="userSpaceOnUse">
            <rect width="16" height="12" fill="#88a746" />
            <circle cx="4" cy="4" r="2.4" fill="#f2c230" opacity="0.85" />
            <circle cx="12" cy="9" r="2" fill="#e8a91c" opacity="0.75" />
          </pattern>
          <pattern id="pz-wheat" width="12" height="10" patternUnits="userSpaceOnUse">
            <rect width="12" height="10" fill="#aaca68" />
            <circle cx="3" cy="3" r="1.6" fill="#6f9a3c" opacity="0.7" />
            <circle cx="9" cy="8" r="1.4" fill="#4f7a2c" opacity="0.6" />
          </pattern>
          <pattern id="pz-frost" width="22" height="16" patternUnits="userSpaceOnUse">
            <rect width="22" height="16" fill="#84b5c4" />
            <circle cx="5" cy="5" r="2.4" fill="#dff3ff" opacity="0.9" />
            <path d="M16 3 l2 4 l-2 4 l-2 -4z" fill="#11718c" />
            <circle cx="11" cy="12" r="1.6" fill="#f7da55" opacity="0.6" />
          </pattern>
          <linearGradient id="pz-haze" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe9bb" stopOpacity="0.95" />
            <stop offset="0.35" stopColor="#ffe9bb" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="1200" height="800" fill="url(#pz-sky)" />
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#ffffff" opacity="0.8" />
        ))}
        <circle cx="960" cy="150" r="120" fill="url(#pz-moon)" />
        <circle cx="960" cy="150" r="22" fill="#fffdf1" />
        <path d="M0 470 C180 420 330 452 520 438 S900 410 1200 446 L1200 800 L0 800Z" fill="#84ad74" />
        <path d="M0 486 C240 462 420 478 640 470 S1000 458 1200 474 L1200 800 L0 800Z" fill="#4a8257" />
        {QUADS.map((q) => (
          <polygon
            key={q.key}
            points={q.points}
            fill={q.hero ? "url(#pz-frost)" : q.wheat ? "url(#pz-wheat)" : "url(#pz-mustard)"}
            stroke={q.hero ? "#11718c" : "#8a744c"}
            strokeOpacity={q.hero ? 1 : 0.35}
            strokeWidth={q.hero ? 2.5 : 1}
          />
        ))}
        <rect x="0" y="470" width="1200" height="330" fill="url(#pz-haze)" />
        {/* pin over the hero field */}
        <line x1={HERO_QUAD.cx} y1={HERO_QUAD.cy} x2={HERO_QUAD.cx} y2={HERO_QUAD.cy - 150} stroke="#11718c" strokeWidth="2" opacity="0.8" />
        <circle cx={HERO_QUAD.cx} cy={HERO_QUAD.cy} r="7" fill="none" stroke="#11718c" strokeWidth="2" />
        <circle cx={HERO_QUAD.cx} cy={HERO_QUAD.cy - 150} r="4" fill="#11718c" />
      </svg>

      <div className="relative z-10 mx-auto flex max-w-5xl flex-col px-5 pb-12 pt-5 text-white sm:px-10">
        <IntroTopBar onSkip={onSkip} />
        <div className="mt-10 sm:mt-16">
          <IntroTitle />
        </div>
        <ol className="mt-8 max-w-2xl space-y-3 rounded-2xl bg-[#fffdf2]/70 p-5 ring-1 ring-white/10 backdrop-blur-sm sm:p-6">
          {(["introBeatDistrict", "introBeatField", "introBeatAction", "introBeatFrost"] as const).map((key, i) => (
            <li key={key} className="flex gap-3 text-base leading-7 sm:text-lg">
              <span className="mt-1 font-mono text-xs text-[#11718c]">{String(i + 1).padStart(2, "0")}</span>
              <span className={key === "introBeatAction" ? "font-semibold text-[#f7da55]" : undefined}>{t(key)}</span>
            </li>
          ))}
        </ol>
        <div className="mt-4 max-w-2xl rounded-2xl bg-[#fffdf2]/80 p-5 ring-1 ring-white/10 backdrop-blur-sm sm:p-6">
        <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
          <span className="rounded-full bg-[#11718c]/15 px-3 py-1 text-[#cfeaff] ring-1 ring-[#11718c]/40">
            {clockLabel(11)} · {t("canopyTemp")} {formatCelsius(coldest)}
          </span>
          <span className="text-xs leading-5 text-white/75">{t("introDemoNight")}</span>
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-xl bg-white px-5 py-3 text-center font-semibold text-emerald-900 shadow hover:bg-lime-50"
          >
            {t("introEnter")} ↓
          </button>
          <p className="text-xs leading-5 text-white/75">{t("footerDisclaimer")}</p>
        </div>
        </div>
      </div>
    </div>
  );
}
