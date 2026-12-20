"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { finishLogin } from "../../../lib/session";
import { useLanguage } from "../../../lib/i18n";

export default function Callback() {
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  const { lang } = useLanguage();
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishLogin().catch(() => setFailed(true));
  }, []);
  return <div className="glass p-6 text-white">
    {failed ? <Link href="/fields">{lang === "hi" ? "साइन इन नहीं हुआ। पुनः प्रयास करें।" : "Sign-in failed. Try again."}</Link> : "…"}
  </div>;
}
