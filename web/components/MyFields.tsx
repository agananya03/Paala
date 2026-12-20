"use client";

// Home: one tap back to the fields set up on this phone, plus (optionally) the live demo
// field so anyone can see real output without setting up a field first.

import { FieldCard } from "./FieldsBoard";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import { type SavedField } from "../lib/myFields";
import { accountFields } from "../lib/api";

// Set NEXT_PUBLIC_DEMO_FIELD_ID to the deployed demo field (Fatehpur) to show its card.
const DEMO_FIELD_ID = process.env.NEXT_PUBLIC_DEMO_FIELD_ID || "";

export default function MyFields() {
  const { t } = useLanguage();
  const [fields, setFields] = useState<SavedField[]>([]);

  useEffect(() => {
    let active = true;
    accountFields().then(list => { if (active) setFields(list); }).catch(() => setFields([]));
    return () => { active = false; };
  }, []);

  const mine = fields.filter((f) => f.fieldId !== DEMO_FIELD_ID);
  if (!mine.length && !DEMO_FIELD_ID) return null;

  return (
    <ul className="field-list grid gap-4 sm:grid-cols-2">
      {mine.map(field => (
        <FieldCard key={field.fieldId} field={field}
          onForget={() => setFields(fields.filter(item => item.fieldId !== field.fieldId))} />
      ))}
      {DEMO_FIELD_ID && (
        <li className="glass-advice p-5">
          <h2 className="text-lg font-semibold text-white">{t("demoFieldTitle")}</h2>
          <Link
            href={`/field/${DEMO_FIELD_ID}`}
            className="mt-4 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-lime-50"
          >
            {t("demoFieldCta")}
          </Link>
        </li>
      )}
    </ul>
  );
}
