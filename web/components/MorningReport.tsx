"use client";

import { useState } from "react";
import { ApiError, reportFrost } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import type { HistoryNight } from "../lib/types";

export default function MorningReport({ fieldId, nights, refresh }: {
  fieldId: string;
  nights: HistoryNight[];
  refresh: () => void;
}) {
  const { lang, t } = useLanguage();
  const hi = lang === "hi";
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const ist = Date.now() + 330 * 60000;
  const night = new Date(ist - 86400000).toISOString().slice(0, 10);
  const row = nights.find(n => n.night === night);
  if (!row || row.checkin?.frost || new Date(ist).getUTCHours() < 8) return null;

  return (
    <form key={night} className="glass space-y-4 p-5 text-white" onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setStatus("saving");
      try {
        await reportFrost(fieldId, night, String(data.get("frost")), String(data.get("action")));
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409)) {
          setStatus("error");
          return;
        }
      }
      refresh();
    }}>
      <fieldset>
        <legend className="font-bold">{hi ? "कल रात खेत में पाला पड़ा था?" : "Did you see frost last night?"} · {night}</legend>
        <div className="flex flex-wrap gap-3">
          {(["yes", "no", "unsure"] as const).map(value => (
            <label key={value} className="flex min-h-12 items-center gap-2">
              <input type="radio" name="frost" value={value} required />{t(`frost_${value}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">{hi ? "आपने क्या किया?" : "What did you do?"}
        <select required name="action" defaultValue="" className="mt-2 block rounded-xl bg-white p-3 text-slate-950">
          <option disabled value="">{hi ? "चुनें" : "Choose"}</option>
          {(["irrigated", "sprayed", "smoke", "nothing"] as const).map(value => (
            <option key={value} value={value}>{t(`action_${value}`)}</option>
          ))}
        </select>
      </label>
      <button disabled={status === "saving"} className="rounded-xl bg-sky-100 px-5 py-3 font-bold text-sky-950">
        {hi ? "जवाब दर्ज करें" : "Save observation"}
      </button>
      {status === "error" && <p role="alert">{t("errorGeneric")}</p>}
    </form>
  );
}
