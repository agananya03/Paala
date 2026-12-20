"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { forecastOwner } from "../../../lib/session";
import { expiresAt, forgetForecast, saveForecast, savedForecast, type SavedForecast } from "../../../lib/savedForecast";
import { ApiError, getField, getHistory, getTonight, scheduleExpiry } from "../../../lib/api";
import { useLanguage, type MessageKey } from "../../../lib/i18n";
import type { FieldRecord, HistoryNight, ModelOutput } from "../../../lib/types";
import TonightView from "../../../components/TonightView";

const FieldSettings = dynamic(() => import("../../../components/FieldSettings"));
const MorningReport = dynamic(() => import("../../../components/MorningReport"));
const HistoryList = dynamic(() => import("../../../components/HistoryList"));

type Status = "loading" | "ready" | "pending" | "error";
type Tab = "tonight" | "history" | "settings";
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: "tonight", label: "tabTonight" },
  { id: "history", label: "tabHistory" },
  { id: "settings", label: "tabSettings" },
];

// The tab lives in the URL hash (#history, #settings) so the back button and shared links work.
function tabFromHash(): Tab {
  if (typeof window === "undefined") return "tonight";
  const h = window.location.hash.replace("#", "");
  return h === "history" || h === "settings" ? h : "tonight";
}

export default function FieldPage() {
  const params = useParams<{ id: string }>();
  const fieldId = Array.isArray(params.id) ? params.id[0] : params.id;
  return <FieldDashboard key={fieldId} fieldId={fieldId} />;
}

function FieldDashboard({ fieldId }: { fieldId: string }) {
  const { t, lang } = useLanguage();
  const [tab, setTab] = useState<Tab>("tonight");
  const [status, setStatus] = useState<Status>("loading");
  const [field, setField] = useState<FieldRecord | null>(null);
  const [output, setOutput] = useState<ModelOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryNight[] | null>(null);
  const [historyError, setHistoryError] = useState(false);

  const [saved, setSaved] = useState<SavedForecast | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const retry = () => setRefresh(value => value + 1);
    window.addEventListener("online", retry);
    window.addEventListener("offline", retry);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("offline", retry);
    };
  }, []);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => {
      forgetForecast();
      setSaved(null);
      setError(lang === "hi" ? "सहेजे गए पूर्वानुमान का समय निकल गया। इंटरनेट से जुड़ें।"
        : "Saved forecast expired. Reconnect to check for an update.");
      setStatus("error");
    }, Math.max(0, expiresAt(saved) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [saved, lang]);
  useEffect(() => {
    const sync = () => setTab(tabFromHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const choose = useCallback((next: Tab) => {
    setTab(next);
    const url = next === "tonight" ? window.location.pathname : `${window.location.pathname}#${next}`;
    window.history.replaceState(null, "", url);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setStatus("loading");
      setError(null);
      setSaved(null);
      const owner = await forecastOwner().catch(() => "");
      if (cancelled) return;
      try {
        if (!navigator.onLine) throw new ApiError(0, "network_error", t("loadError"));
        const fieldResult = await getField(fieldId);
        if (fieldResult.fieldId !== fieldId) throw new ApiError(502, "invalid_field", t("loadError"));
        if (cancelled) return;
        setField(fieldResult);
        const tonight = await getTonight(fieldId);
        if (cancelled) return;
        if (tonight && (tonight.fieldId !== fieldId || tonight.mode !== "live")) {
          throw new ApiError(502, "invalid_forecast", t("loadError"));
        }
        saveForecast(owner, fieldId, tonight);
        if (!tonight) {
          setStatus("pending");
        } else {
          setOutput(tonight);
          setStatus("ready");
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "network_error") {
          const copy = savedForecast(owner, fieldId);
          if (copy) {
            setSaved(copy);
            setStatus("error");
            return;
          }
        } else {
          forgetForecast();
          setField(null);
          setHistory(null);
        }
        setError(err instanceof Error ? err.message : t("loadError"));
        setStatus("error");
      }
    }
    if (fieldId) void load();
    return () => {
      cancelled = true;
    };
  }, [fieldId, t, refresh]);

  useEffect(() => {
    if (status === "ready" && output) {
      return scheduleExpiry(output, () => {
        forgetForecast();
        setOutput(null);
        setStatus("pending");
      });
    }
  }, [status, output]);

  // Past nights load only when the tab is first opened.
  useEffect(() => {
    if (tab !== "history" || history !== null || !fieldId) return;
    let cancelled = false;
    getHistory(fieldId)
      .then((r) => !cancelled && setHistory(r.nights))
      .catch(() => !cancelled && setHistoryError(true));
    return () => {
      cancelled = true;
    };
  }, [tab, history, fieldId]);

  return (
    <div className="space-y-4">
      <Link href="/" className="night-text text-sm font-medium text-[#a8e1ff] hover:underline">
        ← {t("backHome")}
      </Link>

      {field && (
        <div role="tablist" aria-label={field.name} className="glass flex gap-1 p-1">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => choose(id)}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                tab === id ? "bg-white text-emerald-900" : "text-white/80 hover:bg-white/10"
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}

      {status === "loading" && <div className="glass p-6 text-white/70">{t("loading")}</div>}
      {saved && (!field || tab === "tonight") && (
        <div className="glass-info p-6" role="status">
          <p className="font-semibold">{lang === "hi"
            ? "सहेजा हुआ पूर्वानुमान। कोई कदम उठाने से पहले इंटरनेट से जुड़कर नई सलाह देखें।"
            : "Saved forecast. Reconnect and check the latest advice before taking action."}</p>
          <p>{t("lastUpdated")} · {new Date(saved.issuedAt).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", {
            timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
          })} IST</p>
          <p>{lang === "hi" ? "फसल के पास न्यूनतम तापमान" : "Estimated crop low"} {saved.low} °C ·{" "}
            {lang === "hi" ? "पाले की संभावना" : "Chance of frost"} {Math.round(saved.chance * 100)}%</p>
        </div>
      )}
      {status === "error" && !saved && (
        <div role="alert" className="glass-error p-6 text-red-100">
          <p className="font-semibold">{t("loadError")}</p>
          {error && <p className="mt-1 text-sm">{error}</p>}
        </div>
      )}

      {field && tab === "tonight" && (
        <div role="tabpanel" id="panel-tonight" aria-labelledby="tab-tonight">
          {status === "pending" && <div className="glass-info p-6 text-sky-100">{t("pending")}</div>}
          {status === "ready" && output && <TonightView field={field} output={output} />}
        </div>
      )}

      {field && tab === "history" && (
        <div role="tabpanel" id="panel-history" aria-labelledby="tab-history">
          {historyError ? (
            <div role="alert" className="glass-error p-6 text-red-100">{t("errorGeneric")}</div>
          ) : history === null ? (
            <div className="glass p-6 text-white/70">{t("loading")}</div>
          ) : (
            <div className="space-y-4">
              <MorningReport fieldId={fieldId} nights={history} refresh={() => setHistory(null)} />
              <HistoryList nights={history} />
            </div>
          )}
        </div>
      )}

      {field && tab === "settings" && (
        <div role="tabpanel" id="panel-settings" aria-labelledby="tab-settings">
          <FieldSettings
            field={field}
            onSaved={(saved) => {
              forgetForecast();
              setField(saved);
            }}
          />
        </div>
      )}
    </div>
  );
}
