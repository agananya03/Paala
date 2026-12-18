"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getField, getTonight } from "../../../lib/api";
import { useLanguage } from "../../../lib/i18n";
import type { FieldRecord, ModelOutput } from "../../../lib/types";
import TonightView from "../../../components/TonightView";

type Status = "loading" | "ready" | "pending" | "error";

export default function FieldPage() {
  const params = useParams<{ id: string }>();
  const fieldId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { t } = useLanguage();
  const [status, setStatus] = useState<Status>("loading");
  const [field, setField] = useState<FieldRecord | null>(null);
  const [output, setOutput] = useState<ModelOutput | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-4">
      <Link href="/" className="text-sm font-medium text-emerald-800 hover:underline">
        ← {t("backHome")}
      </Link>
      {status === "loading" && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-stone-600">{t("loading")}</div>
      )}
      {status === "pending" && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-6 text-sky-900">{t("pending")}</div>
      )}
      {status === "error" && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900">
          <p className="font-semibold">{t("loadError")}</p>
          {error && <p className="mt-1 text-sm">{error}</p>}
        </div>
      )}
      {status === "ready" && output && <TonightView field={field} output={output} />}
    </div>
  );
}
