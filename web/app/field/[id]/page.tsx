"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getField, getHistory, getTonight, scheduleExpiry } from "../../../lib/api";
import { useLanguage, type MessageKey } from "../../../lib/i18n";
import type { FieldRecord, HistoryNight, ModelOutput } from "../../../lib/types";
import FieldSettings from "../../../components/FieldSettings";
import MorningReport from "../../../components/MorningReport";
import HistoryList from "../../../components/HistoryList";
import TonightView from "../../../components/TonightView";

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
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>("tonight");
  const [status, setStatus] = useState<Status>("loading");
  const [field, setField] = useState<FieldRecord | null>(null);
  const [output, setOutput] = useState<ModelOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryNight[] | null>(null);
  const [historyError, setHistoryError] = useState(false);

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
      try {
        const fieldResult = await getField(fieldId);
        if (cancelled) return;
        setField(fieldResult);
        const tonight = await getTonight(fieldId);
        if (cancelled) return;
        if (!tonight) {
          setStatus("pending");
        } else {
          setOutput(tonight);
          setStatus("ready");
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t("loadError"));
        setStatus("error");
      }
    }
    if (fieldId) void load();
    return () => {
      cancelled = true;
    };
  }, [fieldId, t]);

  useEffect(() => {
    if (status === "ready" && output) {
      return scheduleExpiry(output, () => {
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
      {status === "error" && (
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
              setField(saved);
            }}
          />
        </div>
      )}
    </div>
  );
}
