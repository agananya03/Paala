"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { accessToken, configured, onExpired, signIn, signOut } from "../lib/session";
import { useLanguage } from "../lib/i18n";

export default function AccountGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { lang } = useLanguage();
  const hi = lang === "hi";
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!configured) return;
    let active = true;
    accessToken().then(token => { if (active) setSignedIn(!!token); })
      .catch(() => { if (active) setSignedIn(false); });
    const unsubscribe = onExpired(() => setSignedIn(false));
    return () => { active = false; unsubscribe(); };
  }, []);
  if (path === "/auth/callback") return children;
  // Replay is public: demo nights on a fixed demo field, no farmer data.
  // When the account service is not configured (local/demo deployments), setup
  // and field pages must remain usable so a farmer can still register a field.
  const privatePage = /^\/(setup|fields?)(\/|$)/.test(path);
  const setupPage = /^\/setup(\/|$)/.test(path);
  const fieldPage = /^\/field\//.test(path);
  const publicWhenUnconfigured = !configured && (setupPage || fieldPage);
  const requiresLogin = privatePage && !publicWhenUnconfigured;
  const login = hi ? "साइन इन करें" : "Sign in";
  return <>
    <div className="account-actions mb-4 flex items-center justify-end gap-4 text-sm text-white empty:hidden">
      {process.env.NODE_ENV === "development" && privatePage &&
        <Link className="underline" href="/demo">{hi ? "फतेहपुर का ताज़ा पूर्वानुमान" : "Live Fatehpur forecast"}</Link>}
      {configured && signedIn !== null && (!privatePage || signedIn) &&
        <button className="glass px-4 py-2" onClick={() => {
          if (signedIn) setSignedIn(false);
          (signedIn ? signOut() : signIn()).catch(() => setError(true));
        }}>{signedIn ? (hi ? "साइन आउट" : "Sign out") : login}</button>}
    </div>
    {error && <p role="alert">{hi ? "कृपया दोबारा प्रयास करें।" : "Please try again."}</p>}
    {requiresLogin && !signedIn ? <section className="access-page mx-auto max-w-xl space-y-4">
      <div className="page-photo plate-farmer" aria-hidden="true" />
      <h1 className="text-2xl font-bold">{hi ? "आपके खेत" : "Your fields"}</h1>
      <p>
      {!configured ? (hi ? "अभी खाता सेवा उपलब्ध नहीं है।" : "The account service is not configured yet.")
        : signedIn === null ? "…" : (hi ? "अपने खेत देखने और जोड़ने के लिए साइन इन करें।" :
          "Sign in to open your fields or register a new one. You can create an account or recover your password on the sign-in page.")}
      </p>
      {configured && signedIn === false &&
        <button className="farm-primary" onClick={() => signIn().catch(() => setError(true))}>{login} →</button>}
      {!configured && <Link className="farm-primary" href="/area">
        {hi ? "आसपास की ठंड देखें" : "Check local cold risk"} →
      </Link>}
    </section> : <div key={signedIn ? "account" : "public"}>{children}</div>}
  </>;
}
