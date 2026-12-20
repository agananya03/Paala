"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "../lib/i18n";
import Icon from "./Icon";

export default function ThemeToggle() {
  const { lang } = useLanguage();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.theme === "dark"));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const sync = (event: StorageEvent) => {
      if (event.key !== "paala.theme" && event.key !== null) return;
      const next = event.newValue === "dark";
      document.documentElement.dataset.theme = next ? "dark" : "light";
      setDark(next);
    };
    window.addEventListener("storage", sync);
    return () => { observer.disconnect(); window.removeEventListener("storage", sync); };
  }, []);

  function toggle() {
    const next = document.documentElement.dataset.theme !== "dark";
    const theme = next ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    setDark(next);
    try { localStorage.setItem("paala.theme", theme); } catch { /* Keep this tab usable without storage. */ }
  }

  const label = dark
    ? (lang === "hi" ? "लाइट मोड चालू करें" : "Switch to light mode")
    : (lang === "hi" ? "डार्क मोड चालू करें" : "Switch to dark mode");

  return (
    <button type="button" className="farm-menu theme-toggle" onClick={toggle} title={label} aria-label={label}>
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}
