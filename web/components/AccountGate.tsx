"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { accessToken, configured, demoNoAuth, onExpired, signIn, signOut } from "../lib/session";
import { useLanguage } from "../lib/i18n";

export default function AccountGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { lang } = useLanguage();
  const hi = lang === "hi";
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (demoNoAuth || !configured) return;
    let active = true;
    accessToken().then(token => { if (active) setSignedIn(!!token); })
      .catch(() => { if (active) setSignedIn(false); });
    const unsubscribe = onExpired(() => setSignedIn(false));
    return () => { active = false; unsubscribe(); };
  }, []);
  if (path === "/auth/callback" || demoNoAuth) return children;
  // Replay is public: demo nights on a fixed demo field, no farmer data.
  // Field setup and field pages need a signed-in farmer because the API checks
  // the Cognito access token and field ownership on every private route.
  const privatePage = /^\/(setup|fields?)(\/|$)/.test(path);
  const login = hi ? "साइन इन करें" : "Sign in";
  const authLabel = hi ? "साइन इन करें / खाता बनाएँ" : "Sign in / Create account";
  return <>
    <div className="account-actions mb-4 flex items-center justify-end gap-4 text-sm text-white empty:hidden">
      {process.env.NODE_ENV === "development" && privatePage &&
        <Link className="underline" href="/demo">{hi ? "फतेहपुर का ताज़ा पूर्वानुमान" : "Live Fatehpur forecast"}</Link>}
      {configured && signedIn !== null && (!privatePage || signedIn) &&
        <button className="glass px-4 py-2" onClick={() => {
          if (signedIn) setSignedIn(false);
          Promise.resolve().then(() => (signedIn ? signOut() : signIn())).catch(() => setError(true));
        }}>{signedIn ? (hi ? "साइन आउट" : "Sign out") : authLabel}</button>}
    </div>
    {error && <p role="alert">{hi ? "कृपया दोबारा प्रयास करें।" : "Please try again."}</p>}
    {privatePage && !signedIn ? <section className="access-page auth-gate mx-auto max-w-xl space-y-4">
      <div className="page-photo plate-farmer" aria-hidden="true" />
      <h1 className="text-2xl font-bold">{configured ? authLabel : (hi ? "साइन इन उपलब्ध नहीं" : "Sign in unavailable")}</h1>
      <p>
      {!configured ? (hi ? "अभी खाता सेवा उपलब्ध नहीं है। साइन इन और खाता बनाने के लिए वेबसाइट पर Cognito सेटिंग्स जोड़ें।" : "The account service is not configured yet. Add the Cognito settings for this website to enable sign-in and account creation.")
        : signedIn === null ? (hi ? "साइन इन जाँचा जा रहा है…" : "Checking sign-in…") : (hi ? "अपना खेत जोड़ने और आज रात की सलाह देखने के लिए साइन इन करें, या नया खाता बनाएँ।" :
          "Sign in to add your field and see tonight’s advice, or create a new account. New here? Choose “Sign up” on the secure sign-in page.")}
      </p>
      {configured && signedIn === false &&
        <button className="farm-primary" onClick={() => {
          Promise.resolve().then(() => signIn()).catch(() => setError(true));
        }}>{authLabel} →</button>}
      {!configured && <Link className="farm-primary" href="/area">
        {hi ? "आसपास की ठंड देखें" : "Check local cold risk"} →
      </Link>}
    </section> : <div key={signedIn ? "account" : "public"}>{children}</div>}
  </>;
}
