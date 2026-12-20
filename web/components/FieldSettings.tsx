"use client";

// Settings tab: what changes during a season (sowing date if it was wrong, power hours,
// language) and how Paala reaches the farmer (Telegram link, phone calls).

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ApiError, testCall, updateField } from "../lib/api";
import { useLanguage, type MessageKey } from "../lib/i18n";
import type { FieldRecord, Lang } from "../lib/types";

// API error code from POST /fields/{id}/test-call -> what the farmer reads.
const TEST_CALL_ERRORS: Record<string, MessageKey> = {
  no_phone: "testCallSaveFirst",
  too_many_test_calls: "testCallLimited",
  number_not_verified: "testCallNotVerified",
};

// +91 then a 10-digit Indian mobile number starting 6-9.
export const INDIAN_MOBILE_RE = /^\+91[6-9]\d{9}$/;

/** Accepts "98765 43210", "+91 98765-43210", "09876543210"; returns +91XXXXXXXXXX or null. */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");
  let n = digits;
  if (/^0\d{10}$/.test(n)) n = `+91${n.slice(1)}`;
  else if (/^\d{10}$/.test(n)) n = `+91${n}`;
  else if (/^91\d{10}$/.test(n)) n = `+${n}`;
  return INDIAN_MOBILE_RE.test(n) ? n : null;
}

export default function FieldSettings({ field, onSaved }: { field: FieldRecord; onSaved: (f: FieldRecord) => void }) {
  const { t, setLang } = useLanguage();
  const [name, setName] = useState(field.name);
  const [sowingDate, setSowingDate] = useState(field.sowingDate);
  const [powerStart, setPowerStart] = useState(field.powerStart);
  const [powerEnd, setPowerEnd] = useState(field.powerEnd);
  const [fieldLang, setFieldLang] = useState<Lang>(field.lang);
  const [phone, setPhone] = useState(field.phone ?? "");
  const [callOptIn, setCallOptIn] = useState(field.callOptIn === true);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [phoneError, setPhoneError] = useState(false);
  const [call, setCall] = useState<"idle" | "calling" | "called" | "error">("idle");
  const [callMessage, setCallMessage] = useState<MessageKey | null>(null);

  // Calls the number already saved on the field, so an unsaved edit is never dialled.
  async function onTestCall() {
    if (!field.phone) {
      setCall("error");
      setCallMessage("testCallSaveFirst");
      return;
    }
    setCall("calling");
    setCallMessage(null);
    try {
      await testCall(field.fieldId);
      setCall("called");
      setCallMessage("testCallStarted");
    } catch (error) {
      setCall("error");
      const code = error instanceof ApiError ? error.code : "";
      setCallMessage(TEST_CALL_ERRORS[code] ?? "testCallFailed");
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = phone.trim() ? normalisePhone(phone) : null;
    if (phone.trim() && !cleaned) {
      setPhoneError(true);
      return;
    }
    setPhoneError(false);
    setStatus("saving");
    try {
      const saved = await updateField(field.fieldId, {
        name: name.trim() || field.name,
        sowingDate,
        powerWindow: { start: powerStart, end: powerEnd },
        lang: fieldLang,
        phone: cleaned,
        callOptIn: cleaned ? callOptIn : false,
      });
      setPhone(saved.phone ?? "");
      setCallOptIn(saved.callOptIn === true);
      setLang(fieldLang);
      onSaved(saved);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section className="glass space-y-4 p-5 sm:p-6">
        <p className="text-sm text-white/80">{t("settingsIntro")}</p>
        <div>
          <label htmlFor="s-name" className="mb-1 block text-sm font-medium text-white/85">{t("fieldName")}</label>
          <input id="s-name" className="glass-input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="s-sowing" className="mb-1 block text-sm font-medium text-white/85">{t("sowingDate")}</label>
            <input id="s-sowing" type="date" className="glass-input" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="s-pstart" className="mb-1 block text-sm font-medium text-white/85">{t("powerWindowStart")}</label>
            <input id="s-pstart" type="time" className="glass-input" value={powerStart} onChange={(e) => setPowerStart(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="s-pend" className="mb-1 block text-sm font-medium text-white/85">{t("powerWindowEnd")}</label>
            <input id="s-pend" type="time" className="glass-input" value={powerEnd} onChange={(e) => setPowerEnd(e.target.value)} required />
          </div>
        </div>
        <div>
          <label htmlFor="s-lang" className="mb-1 block text-sm font-medium text-white/85">{t("language")}</label>
          <select id="s-lang" className="glass-input" value={fieldLang} onChange={(e) => setFieldLang(e.target.value as Lang)}>
            <option value="hi">{t("hindi")}</option>
            <option value="en">{t("english")}</option>
          </select>
        </div>
      </section>

      <section className="glass space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-white">{t("alertsTitle")}</h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {!field.telegramLinked && field.telegramLink && (
            <div className="rounded-xl bg-white p-2 shadow-sm">
              <QRCodeSVG value={field.telegramLink} size={110} />
            </div>
          )}
          <div className="space-y-1 text-sm">
            <p className={field.telegramLinked ? "font-semibold text-emerald-200" : "font-semibold text-amber-200"}>
              {field.telegramLinked ? `✓ ${t("telegramLinked")}` : t("telegramNotLinked")}
            </p>
            {!field.telegramLinked && field.telegramLink && (
              <a href={field.telegramLink} target="_blank" rel="noreferrer" className="break-all text-[#a8e1ff] underline">
                {t("linkTelegram")}
              </a>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="s-phone" className="mb-1 block text-sm font-medium text-white/85">{t("phoneLabel")}</label>
          <input
            id="s-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className="glass-input"
            placeholder="+91 98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-describedby="s-phone-hint"
            aria-invalid={phoneError}
          />
          <p id="s-phone-hint" className={`mt-1 text-xs ${phoneError ? "text-red-200" : "text-white/60"}`}>
            {phoneError ? t("phoneInvalid") : t("phoneHint")}
          </p>
        </div>
        <label className="flex items-start gap-3 text-sm text-white/90">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 accent-emerald-400"
            checked={callOptIn}
            disabled={!phone.trim()}
            onChange={(e) => setCallOptIn(e.target.checked)}
          />
          <span>{t("callOptInLabel")}</span>
        </label>
        <div className="space-y-2">
          <button
            type="button"
            onClick={onTestCall}
            disabled={call === "calling"}
            className="glass-button w-full px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            📞 {call === "calling" ? t("testCallCalling") : t("testCallButton")}
          </button>
          {callMessage && (
            <p role="status" className={`text-sm ${call === "called" ? "text-emerald-100" : "text-amber-100"}`}>
              {t(callMessage)}
            </p>
          )}
        </div>
      </section>

      {status === "saved" && <p role="status" className="glass-advice px-4 py-3 text-sm text-emerald-50">{t("settingsSaved")}</p>}
      {status === "error" && <p role="alert" className="glass-error px-4 py-3 text-sm text-red-100">{t("settingsError")}</p>}
      <button
        type="submit"
        disabled={status === "saving"}
        className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-emerald-900 shadow hover:bg-lime-50 disabled:opacity-60"
      >
        {status === "saving" ? t("settingsSaving") : t("settingsSave")}
      </button>
    </form>
  );
}
