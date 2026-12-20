"use client";

import type { MessageKey } from "../lib/i18n";
import { useLanguage } from "../lib/i18n";

const KNOWN = new Set(["CLEAR_SKY", "LOW_WIND", "DRY_AIR", "FLOWERING"]);

/** The model's reason codes ("why tonight is risky") as plain words. */
export default function ReasonChips({ codes }: { codes: string[] }) {
  const { t } = useLanguage();
  const known = codes.filter((c) => KNOWN.has(c));
  return (
    <section className="glass p-5">
      <p className="hud-label">{t("whyTitle")}</p>
      {known.length ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {known.map((c) => (
            <li key={c} className="rounded-full bg-white/10 px-3 py-1 text-sm text-white ring-1 ring-white/20">
              {t(`reason${c}` as MessageKey)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-white/75">{t("reasonNone")}</p>
      )}
    </section>
  );
}
