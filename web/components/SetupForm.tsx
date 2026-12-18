"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { createField } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import type { Crop, FieldCreatedResponse } from "../lib/types";

const MapPin = dynamic(() => import("./MapPin"), {
  ssr: false,
  loading: () => <div className="h-60 w-full rounded-xl border border-stone-200 bg-stone-100" />,
});

const inputClass =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200";

export default function SetupForm() {
  const { lang, t } = useLanguage();
  const [name, setName] = useState("Rameshwar's field");
  const [lat, setLat] = useState("27.99");
  const [lon, setLon] = useState("74.95");
  const [crop, setCrop] = useState<Crop>("mustard");
  const [sowingDate, setSowingDate] = useState("2026-10-26");
  const [powerStart, setPowerStart] = useState("18:00");
  const [powerEnd, setPowerEnd] = useState("23:00");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FieldCreatedResponse | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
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
      });
      setResult(created);
    } catch {
      setError(t("setupError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{t("setupTitle")}</h1>
        <p className="mt-1 text-sm text-stone-600">{t("setupIntro")}</p>
      </div>

      {result ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <h2 className="text-lg font-semibold text-emerald-950">{t("linkTelegram")}</h2>
          <p className="mt-1 text-sm text-emerald-900">{t("telegramHint")}</p>
          <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="rounded-xl bg-white p-3 shadow-sm">
              <QRCodeSVG value={result.telegramLink} size={150} />
            </div>
            <div className="space-y-2">
              <a href={result.telegramLink} target="_blank" rel="noreferrer" className="inline-block break-all font-medium text-emerald-800 underline">
                {result.telegramLink}
              </a>
              <p className="text-xs text-stone-600">
                {t("fieldIdLabel")}: {result.fieldId}
              </p>
              <Link
                href={`/field/${result.fieldId}`}
                className="inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                {t("openField")}
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div>
            <label htmlFor="field-name" className="mb-1 block text-sm font-medium text-stone-800">
              {t("fieldName")}
            </label>
            <input id="field-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("fieldNamePlaceholder")} required />
          </div>

          <div>
            <p className="mb-1 text-sm font-medium text-stone-800">{t("mapHint")}</p>
            <MapPin lat={Number(lat)} lon={Number(lon)} onPick={(newLat, newLon) => { setLat(newLat.toFixed(4)); setLon(newLon.toFixed(4)); }} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lat" className="mb-1 block text-sm font-medium text-stone-800">{t("latitude")}</label>
              <input id="lat" className={inputClass} type="number" step="0.0001" min={-90} max={90} value={lat} onChange={(e) => setLat(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="lon" className="mb-1 block text-sm font-medium text-stone-800">{t("longitude")}</label>
              <input id="lon" className={inputClass} type="number" step="0.0001" min={-180} max={180} value={lon} onChange={(e) => setLon(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="crop" className="mb-1 block text-sm font-medium text-stone-800">{t("crop")}</label>
              <select id="crop" className={inputClass} value={crop} onChange={(e) => setCrop(e.target.value as Crop)}>
                <option value="mustard">{t("mustard")}</option>
                <option value="potato">{t("potato")}</option>
                <option value="chickpea">{t("chickpea")}</option>
                <option value="wheat">{t("wheat")}</option>
              </select>
            </div>
            <div>
              <label htmlFor="sowing-date" className="mb-1 block text-sm font-medium text-stone-800">{t("sowingDate")}</label>
              <input id="sowing-date" className={inputClass} type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="power-start" className="mb-1 block text-sm font-medium text-stone-800">{t("powerWindowStart")}</label>
              <input id="power-start" className={inputClass} type="time" value={powerStart} onChange={(e) => setPowerStart(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="power-end" className="mb-1 block text-sm font-medium text-stone-800">{t("powerWindowEnd")}</label>
              <input id="power-end" className={inputClass} type="time" value={powerEnd} onChange={(e) => setPowerEnd(e.target.value)} required />
            </div>
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-stone-800">{t("emailOptional")}</label>
            <input id="email" className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {submitting ? t("registering") : t("registerField")}
          </button>
        </form>
      )}
    </div>
  );
}
