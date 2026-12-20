"use client";

// Switches between the default look and the opt-in "Bloom" look (app/bloom.css).
// Bloom is a night look, so it shows the dark palette underneath; turning it off
// restores whatever light/dark choice the visitor had saved.
import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import Icon from "./Icon";

const KEY = "paala.look";

export function applyLook(bloom: boolean) {
  const root = document.documentElement;
  if (bloom) {
    root.dataset.look = "bloom";
    root.dataset.theme = "dark";
  } else {
    delete root.dataset.look;
    let saved: string | null = null;
    try { saved = localStorage.getItem("paala.theme"); } catch { /* storage may be blocked */ }
    root.dataset.theme = saved === "dark" ? "dark" : "light";
  }
  try { localStorage.setItem(KEY, bloom ? "bloom" : "classic"); } catch { /* keep the tab usable */ }
}

export default function LookToggle() {
  const { lang } = useLanguage();
  const [bloom, setBloom] = useState(false);

  useEffect(() => {
    const read = () => setBloom(document.documentElement.dataset.look === "bloom");
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-look"] });
    return () => observer.disconnect();
  }, []);

  const label = bloom
    ? (lang === "hi" ? "पुराना लुक" : "Classic look")
    : (lang === "hi" ? "नया लुक (ब्लूम)" : "Bloom look");

  return (
    <button type="button" className="farm-menu look-toggle" aria-pressed={bloom} title={label} aria-label={label}
      onClick={() => { applyLook(!bloom); setBloom(!bloom); }}>
      <Icon name="spark" />
    </button>
  );
}
