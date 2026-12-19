"use client";

// One 3D night field behind every page, mounted once in the root layout so it survives
// client-side navigation: the camera glides to a different "station" for each route.

import { usePathname } from "next/navigation";
import { useLanguage } from "../../lib/i18n";
import { useSceneState } from "../../lib/sceneState";
import FrostBackdrop from "./FrostBackdrop";

export const NIGHT_BG = "radial-gradient(120% 90% at 20% 100%, #2a3d63 0%, #0d1830 50%, #050914 100%), #050914";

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
  return (
    <div aria-hidden={introActive || undefined} className="fixed inset-0 -z-10" style={{ background: NIGHT_BG }}>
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
        style={{ background: "linear-gradient(to bottom, rgba(5,9,20,0.35), rgba(5,9,20,0.15) 40%, rgba(5,9,20,0.45))" }}
      />
    </div>
  );
}
