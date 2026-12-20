"use client";

// Home: one tap back to the fields set up on this phone, plus (optionally) the live demo
// field so anyone can see real output without setting up a field first.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { forgetField, loadMyFields, type SavedField } from "../lib/myFields";

// Set NEXT_PUBLIC_DEMO_FIELD_ID to the deployed demo field (Fatehpur) to show its card.
const DEMO_FIELD_ID = process.env.NEXT_PUBLIC_DEMO_FIELD_ID || "";

export default function MyFields() {
  const { t } = useLanguage();
  const [fields, setFields] = useState<SavedField[]>([]);

  useEffect(() => {
    setFields(loadMyFields());
  }, []);

  const mine = fields.filter((f) => f.fieldId !== DEMO_FIELD_ID);
  if (!mine.length && !DEMO_FIELD_ID) return null;

  return (
    <section className="grid gap-4 sm:grid-cols-2">
      {mine.length > 0 && (
        <div className="glass p-5">
          <h2 className="text-lg font-semibold text-white">{t("myFieldsTitle")}</h2>
          <p className="mt-1 text-sm text-white/70">{t("myFieldsHint")}</p>
          <ul className="mt-3 space-y-2">
            {mine.map((f) => (
              <li key={f.fieldId} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
                <Link href={`/field/${f.fieldId}`} className="min-w-0 flex-1 truncate font-semibold text-white hover:underline">
                  {f.name}
                </Link>
                <Link href={`/field/${f.fieldId}`} className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-emerald-900 hover:bg-lime-50">
                  {t("openTonight")}
                </Link>
                <button
                  type="button"
                  onClick={() => setFields(forgetField(f.fieldId))}
                  aria-label={`${t("forgetField")}: ${f.name}`}
                  className="shrink-0 rounded-lg px-2 py-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {DEMO_FIELD_ID && (
        <div className="glass-advice p-5">
          <h2 className="text-lg font-semibold text-white">{t("demoFieldTitle")}</h2>
          <Link
            href={`/field/${DEMO_FIELD_ID}`}
            className="mt-4 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-lime-50"
          >
            {t("demoFieldCta")}
          </Link>
        </div>
      )}
    </section>
  );
}
