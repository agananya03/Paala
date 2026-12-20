"use client";

// Shared field scene on forecast pages, mounted once in the root layout so it survives
// client-side navigation: the camera glides to a different "station" for each route.

import { usePathname } from "next/navigation";
import { useLanguage } from "../../lib/i18n";
import { useSceneState } from "../../lib/sceneState";
import FrostBackdrop from "./FrostBackdrop";

export const FIELD_BG = "radial-gradient(120% 90% at 20% 100%, #fff0c2 0%, #eef6de 50%, #d3ebed 100%), #faf8ed";

/** Camera position (along the intro's rail) and default frost for each route. */
export function stationFor(pathname: string): { p: number; frost: number } {
  if (pathname.startsWith("/field/")) return { p: 0.6, frost: 0.2 };
  if (pathname.startsWith("/replay")) return { p: 0.5, frost: 0.15 };
  if (pathname.startsWith("/setup")) return { p: 0.3, frost: 0 };
  return { p: 0.6, frost: 0.35 }; // home: above the frosting field (the intro ends nearby)
}

export default function SiteBackdrop() {
  const pathname = usePathname() || "/";
  const { t } = useLanguage();
  const { frost, introActive } = useSceneState();
  const station = stationFor(pathname);
  if (pathname === "/" || pathname === "/demo" || pathname.startsWith("/field/")) return null;
  if (!introActive && !pathname.startsWith("/field/") && !["/demo", "/replay"].includes(pathname)) {
    return <div aria-hidden="true" className="reading-bg fixed inset-0 -z-10" />;
  }
  return (
    <div aria-hidden={introActive || undefined} className="fixed inset-0 -z-10" style={{ background: FIELD_BG }}>
      <FrostBackdrop
        p={station.p}
        frost={frost ?? station.frost}
        label={t("introSceneLabel")}
        scrollParallax={0.06}
        subjectOffsetX={0}
        subjectOffsetY={0.28}
        paused={introActive}
      />
      {/* Even veil so light cards and white text both read well over the scene. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: "var(--field-veil)" }}
      />
    </div>
  );
}
