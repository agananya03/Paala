import { randomBytes, randomInt } from "node:crypto";

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Generate a fieldId matching ^f_[A-Za-z0-9_-]{4,21}$. */
export function generateFieldId(): string {
  let suffix = "";
  for (let i = 0; i < 16; i += 1) {
    suffix += ID_ALPHABET[randomInt(0, ID_ALPHABET.length)];
  }
  return `f_${suffix}`;
}

/** Generate a runId matching ^r_[A-Za-z0-9_-]+$. */
export function generateRunId(): string {
  return `r_${randomBytes(20).toString("hex")}`;
}

/** Deep link to the Telegram bot with /start <fieldId>. */
export function telegramLink(fieldId: string, botUsername: string, code: string): string {
  const username = (botUsername || "PaalaAlertBot").replace(/^@/, "");
  return `https://t.me/${username}?start=${encodeURIComponent(fieldId)}_${code}`;
}
