"use client";

// "My fields": every field set up or opened on this phone, each with tonight's level, coldest hour and
// the irrigate-by time, so a farmer (or a son looking after several plots) sees all of them at once.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { accountFields, getTonight, scheduleExpiry } from "../lib/api";
import { adviceText, verdictStyle } from "../lib/advice";
import { useLanguage } from "../lib/i18n";
import { type SavedField } from "../lib/myFields";
import { spokenTime } from "../lib/nightTime";
import { byLabel, prepareOf } from "../lib/outlook";
import type { ModelOutput } from "../lib/types";
import LevelBadge from "./LevelBadge";

const FIELD_ID_RE = /^f_[A-Za-z0-9_-]{4,21}$/;
type Tonight = { state: "loading" } | { state: "pending" } | { state: "error" } | { state: "ok"; output: ModelOutput };

export function FieldCard({ field, onForget }: { field: SavedField; onForget: () => void }) {
  const { t, lang } = useLanguage();
  const [tonight, setTonight] = useState<Tonight>({ state: "loading" });

  useEffect(() => {
    let alive = true;
    getTonight(field.fieldId)
      .then((output) => alive && setTonight(output ? { state: "ok", output } : { state: "pending" }))
      .catch(() => alive && setTonight({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [field.fieldId]);

  const out = tonight.state === "ok" ? tonight.output : null;
  useEffect(() => {
    if (out) return scheduleExpiry(out, () => setTonight({ state: "pending" }));
  }, [out]);
  const style = out && !out.stale ? verdictStyle[out.summary.level] ?? "glass" : "glass";
  return (
    <li className={`${style} flex flex-col gap-3 p-5`}>
      <div className="flex items-start justify-between gap-3">
        <Link href={`/field/${field.fieldId}`} className="min-w-0 text-lg font-semibold text-white hover:underline">
          {field.name}
        </Link>
        {out && !out.stale && <LevelBadge level={out.summary.level} />}
      </div>
      {tonight.state === "loading" && <p className="text-sm text-white/70">{t("boardLoading")}</p>}
      {tonight.state === "pending" && <p className="text-sm text-white/70">{t("boardPending")}</p>}
      {tonight.state === "error" && <p className="text-sm text-red-100">{t("boardError")}</p>}
      {out && (
        <>
          {out.stale ? (
            <p className="text-sm text-amber-100">{t("dataOld")}</p>
          ) : (
            <p className="font-semibold text-white">{adviceText(out, t, lang)}</p>
          )}
          {prepareOf(out) && (
            <p className="text-sm font-medium text-emerald-100">
              🌱 {t("prepareTitle")}: {byLabel(prepareOf(out)!.byDate, out.night, lang, t("prepareToday"), t("prepareTomorrow"))}
            </p>
          )}
          {!out.stale && out.summary.minCanopy !== null && (
            <p className="text-xl font-bold">{out.summary.minCanopy.toFixed(1)} °C · {t("nearCrop")}</p>
          )}
          {!out.stale && <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="hud-label">{t("boardColdest")}</dt>
              <dd className="font-mono tabular-nums text-white">{out.summary.coldestHour ? spokenTime(out.summary.coldestHour, lang) : "–"}</dd>
            </div>
            <div>
              <dt className="hud-label">{t("boardIrrigateBy")}</dt>
              <dd className="font-mono tabular-nums text-white">{out.action.latestStart ? spokenTime(out.action.latestStart, lang) : "–"}</dd>
            </div>
          </dl>}
        </>
      )}
      <div className="mt-auto flex gap-2">
        <Link
          href={`/field/${field.fieldId}`}
          className="flex-1 rounded-xl bg-white px-4 py-2 text-center text-sm font-semibold text-emerald-900 hover:bg-lime-50"
        >
          {t("openTonight")}
        </Link>
        <button
          type="button"
          onClick={onForget}
          aria-label={`${t("forgetField")}: ${field.name}`}
          className="rounded-xl px-3 py-2 text-white/60 ring-1 ring-white/20 hover:bg-white/10 hover:text-white"
        >
          ✕
        </button>
      </div>
    </li>
  );
}

export default function FieldsBoard() {
  const { t } = useLanguage();
  const router = useRouter();
  const [fields, setFields] = useState<SavedField[] | null>(null);
  const [id, setId] = useState("");
  const [idError, setIdError] = useState(false);

  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    accountFields().then(list => { if (active) setFields(list); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  function onOpen(event: React.FormEvent) {
    event.preventDefault();
    const clean = id.trim();
    if (!FIELD_ID_RE.test(clean)) {
      setIdError(true);
      return;
    }
    router.push(`/field/${clean}`);
  }

  return (
    <div className="space-y-6">
      {failed && <p role="alert">{t("loadError")}</p>}
      {fields && fields.length === 0 && (
        <div className="glass p-6 text-white">
          <p>{t("boardEmpty")}</p>
          <Link href="/setup" className="mt-4 inline-block rounded-xl bg-white px-5 py-3 font-semibold text-emerald-900 hover:bg-lime-50">
            {t("setUpField")}
          </Link>
        </div>
      )}
      {fields && fields.length > 0 && (
        <ul className="field-list grid gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <FieldCard key={f.fieldId} field={f} onForget={() => setFields(fields.filter(item => item.fieldId !== f.fieldId))} />
          ))}
        </ul>
      )}
      {fields && fields.length > 0 && <Link href="/setup" className="farm-primary">+ {t("navSetup")}</Link>}
      <details className="learn-row">
      <summary>{t("boardOpenTitle")}</summary>
      <form onSubmit={onOpen} className="glass space-y-3 p-5">
        <label htmlFor="open-id" className="sr-only">{t("boardOpenTitle")}</label>
        <div className="flex gap-2">
          <input
            id="open-id"
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setIdError(false);
            }}
            placeholder="f_7Kx2ab"
            autoComplete="off"
            aria-invalid={idError}
            aria-describedby="open-id-hint"
            className="glass-input min-w-0 flex-1 px-3 py-2 font-mono"
          />
          <button type="submit" className="rounded-xl bg-white px-4 py-2 font-semibold text-emerald-900 hover:bg-lime-50">
            {t("boardOpenButton")}
          </button>
        </div>
        <p id="open-id-hint" className={`text-xs ${idError ? "text-red-200" : "text-white/60"}`}>
          {idError ? t("boardOpenInvalid") : t("boardOpenHint")}
        </p>
      </form>
      </details>
    </div>
  );
}
