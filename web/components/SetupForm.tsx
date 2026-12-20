"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import CropArt from "./CropArt";
import FieldHelpers from "./FieldHelpers";
import { useRef, useState } from "react";
import ListenButton from "./ListenButton";
import { QRCodeSVG } from "qrcode.react";
import { createField } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import { daysBetween } from "../lib/nightTime";
import type { Crop, FieldCreatedResponse } from "../lib/types";
import { normalisePhone } from "./FieldSettings";
import PageIntro from "./PageIntro";

const STEPS = ["stepWhere", "stepCrop", "stepWhen", "stepPower", "stepAlerts"] as const;
const crops = ["mustard", "wheat", "potato", "chickpea"] as const;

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
  const [name, setName] = useState("");
  const [pinVersion, setPinVersion] = useState(0);
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [crop, setCrop] = useState<Crop | null>(null);
  const [sowingDate, setSowingDate] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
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
  const locationReady = !!lat && !!lon && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180;
  const hints = [t("fieldName") + ". " + t("mapHint"), crops.map(c => t(c)).join(", "),
    t("sowingDate"), t("powerWindowStart") + ". " + t("powerWindowEnd"),
    t("phoneHint") + ". " + t("callOptInLabel") + ". " + t("emailOptional")];

  function move(to: number) {
    setError(null);
    setStep(to);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (step < STEPS.length - 1) {
      if (step === 0 && !name.trim()) {
        setError(t("setupError"));
        return;
      }
      if (step === 0 && !locationReady) return setError(t("pickPlace"));
      if (step === 1 && !crop) return setError(t("cropHint"));
      if (step === 2 && (sownDays === null || sownDays < 0)) return setError(t("sownFuture"));
      move(step + 1);
      return;
    }
    const cleanedPhone = phone.trim() ? normalisePhone(phone) : null;
    if (phone.trim() && !cleanedPhone) {
      setPhoneError(true);
      return;
    }
    setPhoneError(false);
    if (!name.trim() || !locationReady || !crop || !sowingDate) {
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
      setResult(created);
    } catch (err) {
      const status = typeof err === "object" && err !== null && "status" in err
        ? (err as { status?: number }).status
        : undefined;
      setError(
        status === 401
          ? (lang === "hi" ? "आपका साइन-इन समाप्त हो गया है। कृपया फिर साइन इन करें।" : "Your sign-in has expired. Please sign in again.")
          : t("setupError"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="reading-page setup-flow space-y-6">
      <PageIntro title={t("setupTitle")} intro={t("setupIntro")} />

      {result ? (
        <section className="glass-advice setup-result p-5">
          <h2 className="farm-success text-2xl font-bold text-white">✓ {t("successTitle")}</h2>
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
        <form onSubmit={onSubmit} className="glass setup-form space-y-4 p-5 sm:p-6" aria-labelledby="setup-step-title">
          <div>
            <p className="hud-label setup-step-count">{t("stepOf", { n: step + 1 })}</p>
            <div className="mt-2 flex gap-1 setup-progress" aria-hidden="true">
              {STEPS.map((key, i) => (
                <span key={key} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-lime-200" : "bg-white/15"}`} />
              ))}
            </div>
            <h2 ref={heading} tabIndex={-1} id="setup-step-title" className="my-4 scroll-mt-8 text-2xl font-semibold text-white">{t(STEPS[step])}</h2>
            <ListenButton text={[t(STEPS[step]), hints[step], error].filter(Boolean).join(". ")} />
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
                <FieldHelpers name={setName} locate={(a, b) => {
                  setLat(a.toFixed(5));
                  setLon(b.toFixed(5));
                  setError(null);
                  setPinVersion(v => v + 1);
                }} />
                <MapPin key={pinVersion} lat={locationReady ? Number(lat) : 27.99} lon={locationReady ? Number(lon) : 74.95}
                  selected={locationReady} onPick={(a, b) => { setLat(String(a)); setLon(String(b)); setError(null); }} />
                {locationReady && <p className="mt-2 text-emerald-200" role="status">✓ {t("placeReady")}</p>}
              </div>
              <details>
              <summary className="cursor-pointer py-3 text-sky-100">{t("manualLocation")}</summary>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lat" className="mb-1 block text-sm font-medium text-white/85">{t("latitude")}</label>
                  <input id="lat" className={inputClass} type="number" step="any" min={-90} max={90} value={lat} onChange={(e) => setLat(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="lon" className="mb-1 block text-sm font-medium text-white/85">{t("longitude")}</label>
                  <input id="lon" className={inputClass} type="number" step="any" min={-180} max={180} value={lon} onChange={(e) => setLon(e.target.value)} />
                </div>
              </div>
              </details>
            </>
          )}

          {step === 1 && (
            <div className="grid grid-cols-2 gap-3" role="group" aria-label={t("crop")}>
              {crops.map(c => (
                <button key={c} type="button" aria-pressed={crop === c}
                  onClick={() => { setCrop(c); setError(null); }}
                  className={`crop-tile rounded-2xl border-2 px-3 py-5 text-xl font-bold ${crop === c ? "border-emerald-200 bg-emerald-950 text-emerald-50" : "border-white/20 bg-white/5 text-white"}`}>
                  <CropArt crop={c} />
                  {crop === c && <span aria-hidden="true">✓ </span>}{t(c)}
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
              <div>
                <label htmlFor="sowing-date" className="mb-1 block text-sm font-medium text-white/85">{t("sowingDate")}</label>
                <input id="sowing-date" className={inputClass} type="date" max={todayIst()} value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} required aria-describedby="sown-ago" />
                {sownDays !== null && (
                  <p id="sown-ago" className={`mt-1 text-sm ${sownDays < 0 ? "text-amber-200" : "text-white/70"}`}>
                    {sownDays < 0 ? t("sownFuture") : t("sownAgo", { days: sownDays })}
                  </p>
                )}
              </div>
          )}

          {step === 3 && (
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
            </>
          )}
          {step === 4 && (
            <>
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

          <div className="setup-actions flex flex-wrap gap-3">
            {step > 0 && (
              <button
                type="button"
                onClick={() => move(step - 1)}
                className="glass-button rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                {t("back")}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl px-5 py-2.5 text-sm font-semibold shadow disabled:opacity-60"
            >
              {step < STEPS.length - 1 ? t("next") : submitting ? t("registering") : t("registerField")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
