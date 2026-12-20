"use client";

// Ask Paala: a floating chat on every page. Speak or type in Hindi or English; every answer can be heard.
// On /field/{id} (signed in) it answers about that field tonight; elsewhere about the past demo night.
// Answers come only from Paala's forecast and frost guide, checked server-side (alerts/functions/notify/chat.py).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { askPaala } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import type { ChatReply, ChatTurn } from "../lib/types";
import Icon from "./Icon";
import ListenButton from "./ListenButton";

interface Message extends ChatTurn {
  reply?: ChatReply;
  error?: boolean;
}

/** The browser's speech-to-text, where it exists (Chrome/Edge on Android and desktop). */
function speechRecognition(): any {
  if (typeof window === "undefined") return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export default function ChatWidget() {
  const path = usePathname() || "/";
  const fieldId = /^\/field\/([^/]+)/.exec(path)?.[1];
  return <Conversation key={fieldId ?? "public"} fieldId={fieldId} />;
}

function Conversation({ fieldId }: { fieldId?: string }) {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const recognizer = useRef<any>(null);

  useEffect(() => setCanSpeak(!!speechRecognition()), []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    // Some browsers return a promise here. React effects may only return cleanup functions.
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages, busy]);
  useEffect(() => () => recognizer.current?.abort?.(), []);

  function close() {
    recognizer.current?.abort?.();
    setOpen(false);
    fab.current?.focus();
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history: ChatTurn[] = messages.filter((m) => !m.error).map(({ role, text }) => ({ role, text }));
    setMessages((list) => [...list, { role: "user", text: question }]);
    setDraft("");
    setBusy(true);
    try {
      const reply = await askPaala(question, lang, history, fieldId);
      setMessages((list) => [...list, { role: "assistant", text: reply.answer, reply }]);
    } catch {
      setMessages((list) => [...list, { role: "assistant", text: t("chatError"), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  function speak() {
    const Recognition = speechRecognition();
    if (!Recognition) return;
    if (listening) {
      recognizer.current?.stop();
      return;
    }
    const r = new Recognition();
    r.lang = lang === "hi" ? "hi-IN" : "en-IN";
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (event: any) => {
      const heard = event.results?.[0]?.[0]?.transcript || "";
      if (heard) send(heard);
    };
    r.onend = r.onerror = () => setListening(false);
    recognizer.current = r;
    setListening(true);
    r.start();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(draft);
  }

  const demo = !fieldId;
  return (
    <>
      {!open && (
        <button ref={fab} type="button" className="ask-fab" onClick={() => setOpen(true)} aria-label={t("chatOpen")}>
          <Icon name="chat" />
          <span>{t("chatOpen")}</span>
        </button>
      )}
      {open && (
        <section className="ask-panel glass" role="dialog" aria-label={t("chatTitle")}
          onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
          <header className="ask-head">
            <div>
              <h2>{t("chatTitle")}</h2>
              <p>{demo ? t("chatAboutDemo") : t("chatAboutField")}</p>
            </div>
            <button type="button" className="ask-icon" onClick={close} aria-label={t("chatClose")}><Icon name="close" /></button>
          </header>

          <div className="ask-log" aria-live="polite">
            {messages.length === 0 && (
              <div className="ask-empty">
                <p>{t("chatIntro")}</p>
                <div className="ask-chips">
                  {(["chatSuggest1", "chatSuggest2", "chatSuggest3"] as const).map((key) => (
                    <button key={key} type="button" className="glass-button" onClick={() => send(t(key))}>{t(key)}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`ask-msg ask-${m.role}${m.error ? " ask-error" : ""}`}>
                <p>{m.text}</p>
                {m.role === "assistant" && !m.error && (
                  <div className="ask-meta">
                    <span className="ask-listen"><ListenButton text={m.text} /></span>
                    {m.reply && (
                      <small>{m.reply.source === "bedrock" && m.reply.guard?.passed ? `✓ ${t("chatChecked")}` : t("chatTemplate")}</small>
                    )}
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="ask-msg ask-assistant ask-typing" role="status">{t("chatThinking")}</div>}
            <div ref={end} />
          </div>

          <form className="ask-form" onSubmit={submit}>
            {canSpeak && (
              <button type="button" className={`ask-icon ask-mic${listening ? " is-on" : ""}`} onClick={speak}
                aria-pressed={listening} aria-label={listening ? t("chatListening") : t("chatSpeak")}>
                <Icon name="mic" />
              </button>
            )}
            <input ref={input} className="glass-input" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)}
              placeholder={listening ? t("chatListening") : t("chatPlaceholder")} aria-label={t("chatPlaceholder")} />
            <button type="submit" className="ask-icon ask-send" disabled={busy || !draft.trim()} aria-label={t("chatSend")}>
              <Icon name="send" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
