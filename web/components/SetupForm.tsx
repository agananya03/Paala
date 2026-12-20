"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { createField } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import { rememberField } from "../lib/myFields";
import { daysBetween } from "../lib/nightTime";
import type { Crop, FieldCreatedResponse } from "../lib/types";
import { normalisePhone } from "./FieldSettings";
import PageBand from "./scene/PageBand";

const STEPS = ["stepWhere", "stepCrop", "stepPower"] as const;

function todayIst(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

const MapPin = dynamic(() => import("./MapPin"), {
  ssr: false,
  loading: () => <div className="h-60 w-full rounded-xl border border-white/15 bg-white/5" />,
});

const inputClass =
  "glass-input";

export default function SetupForm() {
  const { lang, t } = useLanguage();
  const [name, setName] = useState("Rameshwar's field");
  const [lat, setLat] = useState(27.99);
  const [lon, setLon] = useState(74.95);
  const [crop, setCrop] = useState<Crop>("mustard");
  // Pre-fill a typical mustard sowing (about 45 days ago) instead of a fixed date that goes stale.
  const [sowingDate, setSowingDate] = useState(() => todayIst(new Date(Date.now() - 45 * 86400000)));
  const [powerStart, setPowerStart] = useState("18:00");
  const [powerEnd, setPowerEnd] = useState("23:00");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [callOptIn, setCallOptIn] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FieldCreatedResponse | null>(null);

  const sownDays = sowingDate ? daysBetween(sowingDate, todayIst()) : null;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (step < STEPS.length - 1) {
      if (step === 0 && !name.trim()) {
        setError(t("setupError"));
        return;
      }
      setStep(step + 1);
      return;
    }
    const cleanedPhone = phone.trim() ? normalisePhone(phone) : null;
    if (phone.trim() && !cleanedPhone) {
      setPhoneError(true);
      return;
    }
    setPhoneError(false);
    if (!name.trim()) {
      setError(t("setupError"));
      return;
    }
    setSubmitting(true);
    try {
      const created = await createField({
        name: name.trim(),
        lat: Number(lat),
        lon: Number(lon),
        crop,
        sowingDate,
        powerWindow: { start: powerStart, end: powerEnd },
        lang,
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(cleanedPhone ? { phone: cleanedPhone, callOptIn } : {}),
      });
      rememberField(created.fieldId, name.trim());
      setResult(created);
    } catch {
      setError(t("setupError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageBand title={t("setupTitle")} intro={t("setupIntro")} />

      {result ? (
        <section className="glass-advice p-5">
          <h2 className="text-2xl font-bold text-white">✓ {t("successTitle")}</h2>
          <p className="mt-1 text-sm text-white/85">{t("successIntro")}</p>
          <h3 className="mt-5 text-base font-semibold text-white">1 · {t("successStep1")}</h3>
          <p className="mt-1 text-sm text-white/80">{t("telegramHint")}</p>
          <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="rounded-xl bg-white p-3 shadow-sm">
              <QRCodeSVG value={result.telegramLink} size={150} />
            </div>
            <div className="space-y-2">
              <a href={result.telegramLink} target="_blank" rel="noreferrer" className="inline-block break-all font-medium text-[#a8e1ff] underline">
                {result.telegramLink}
              </a>
              <p className="font-mono text-xs text-white/60">
                {t("fieldIdLabel")}: {result.fieldId}
              </p>
            </div>
          </div>
          <h3 className="mt-5 text-base font-semibold text-white">2 · {t("successStep2")}</h3>
          <Link
            href={`/field/${result.fieldId}`}
            className="mt-2 inline-block rounded-xl bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-lime-50"
          >
            {t("openField")}
          </Link>
          {!phone.trim() && (
            <>
              <h3 className="mt-5 text-base font-semibold text-white">3 · {t("successStep3")}</h3>
              <Link href={`/field/${result.fieldId}#settings`} className="mt-1 inline-block text-sm text-[#a8e1ff] underline">
                {t("tabSettings")}
              </Link>
            </>
          )}
        </section>
      ) : (
        <form onSubmit={onSubmit} className="glass space-y-4 p-5 sm:p-6" aria-labelledby="setup-step-title">
          <div>
            <p className="hud-label">{t("stepOf", { n: step + 1 })}</p>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {STEPS.map((key, i) => (
                <span key={key} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-white" : "bg-white/15"}`} />
              ))}
            </div>
            <h2 id="setup-step-title" className="mt-3 text-xl font-semibold text-white">{t(STEPS[step])}</h2>
          </div>

          {step === 0 && (
            <>
              <div>
                <label htmlFor="field-name" className="mb-1 block text-sm font-medium text-white/85">
                  {t("fieldName")}
                </label>
                <input id="field-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("fieldNamePlaceholder")} required />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium text-white/85">{t("mapHint")}</p>
                <MapPin lat={lat} lon={lon} onPick={(newLat, newLon) => { setLat(newLat); setLon(newLon); }} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lat" className="mb-1 block text-sm font-medium text-white/85">{t("latitude")}</label>
                  <input id="lat" className={inputClass} type="number" step="0.0001" min={-90} max={90} value={lat} onChange={(e) => setLat(Number(e.target.value))} />
                </div>
                <div>
                  <label htmlFor="lon" className="mb-1 block text-sm font-medium text-white/85">{t("longitude")}</label>
                  <input id="lon" className={inputClass} type="number" step="0.0001" min={-180} max={180} value={lon} onChange={(e) => setLon(Number(e.target.value))} />
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="crop" className="mb-1 block text-sm font-medium text-white/85">{t("crop")}</label>
                <select id="crop" className={inputClass} value={crop} onChange={(e) => setCrop(e.target.value as Crop)}>
                  <option value="mustard">{t("mustard")}</option>
                  <option value="potato">{t("potato")}</option>
                  <option value="chickpea">{t("chickpea")}</option>
                  <option value="wheat">{t("wheat")}</option>
                </select>
              </div>
              <div>
                <label htmlFor="sowing-date" className="mb-1 block text-sm font-medium text-white/85">{t("sowingDate")}</label>
                <input id="sowing-date" className={inputClass} type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} required aria-describedby="sown-ago" />
                {sownDays !== null && (
                  <p id="sown-ago" className={`mt-1 text-sm ${sownDays < 0 ? "text-amber-200" : "text-white/70"}`}>
                    {sownDays < 0 ? t("sownFuture") : t("sownAgo", { days: sownDays })}
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="power-start" className="mb-1 block text-sm font-medium text-white/85">{t("powerWindowStart")}</label>
                  <input id="power-start" className={inputClass} type="time" value={powerStart} onChange={(e) => setPowerStart(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="power-end" className="mb-1 block text-sm font-medium text-white/85">{t("powerWindowEnd")}</label>
                  <input id="power-end" className={inputClass} type="time" value={powerEnd} onChange={(e) => setPowerEnd(e.target.value)} required />
                </div>
              </div>
              <div>
                <label htmlFor="phone" className="mb-1 block text-sm font-medium text-white/85">{t("phoneLabel")}</label>
                <input
                  id="phone"
                  className={inputClass}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-describedby="phone-hint"
                  aria-invalid={phoneError}
                />
                <p id="phone-hint" className={`mt-1 text-xs ${phoneError ? "text-red-200" : "text-white/60"}`}>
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
              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-white/85">{t("emailOptional")}</label>
                <input id="email" className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="glass-error px-3 py-2 text-sm text-red-100">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            {step > 0 && (
              <button
                type="button"
                onClick={() => { setError(null); setStep(step - 1); }}
                className="rounded-xl border border-white/40 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
              >
                {t("back")}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-emerald-900 shadow hover:bg-lime-50 disabled:opacity-60"
            >
              {step < STEPS.length - 1 ? t("next") : submitting ? t("registering") : t("registerField")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
