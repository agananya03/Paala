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
      <Link href="/" className="night-text text-sm font-medium text-[#a8e1ff] hover:underline">
        ← {t("backHome")}
      </Link>
      {status === "loading" && (
        <div className="glass p-6 text-white/70">{t("loading")}</div>
      )}
      {status === "pending" && (
        <div className="glass-info p-6 text-sky-100">{t("pending")}</div>
      )}
      {status === "error" && (
        <div role="alert" className="glass-error p-6 text-red-100">
          <p className="font-semibold">{t("loadError")}</p>
          {error && <p className="mt-1 text-sm">{error}</p>}
        </div>
      )}
      {status === "ready" && output && <TonightView field={field} output={output} />}
    </div>
  );
}
