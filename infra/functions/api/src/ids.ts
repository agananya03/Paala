import { createHash, randomBytes, randomInt } from "node:crypto";

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const FIELD_ID_SUFFIX_LENGTH = 20;
const TELEGRAM_LINK_TTL_SECONDS = 24 * 60 * 60;

/** Generate a high-entropy fieldId matching the shared fieldId pattern. */
export function generateFieldId(): string {
  let suffix = "";
  for (let i = 0; i < FIELD_ID_SUFFIX_LENGTH; i += 1) {
    suffix += ID_ALPHABET[randomInt(0, ID_ALPHABET.length)];
  }
  return `f_${suffix}`;
}

/** Generate a runId matching ^r_[A-Za-z0-9_-]+$. */
export function generateRunId(): string {
  return `r_${randomBytes(16).toString("hex")}`;
}

/**
 * Create a single-use Telegram start payload. Only the SHA-256 digest is stored
 * with the field; the bearer token is returned once in the deep link.
 */
export function createTelegramLinkCredential(fieldId: string, now = Date.now()) {
  const token = randomBytes(24).toString("base64url");
  const encodedFieldId = Buffer.from(fieldId, "utf8").toString("base64url");
  const startPayload = `${encodedFieldId}_${token}`;
  return {
    startPayload,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: Math.floor(now / 1000) + TELEGRAM_LINK_TTL_SECONDS,
  };
}

/** Deep link to the Telegram bot with an opaque, single-use start payload. */
export function telegramLink(startPayload: string, botUsername: string): string {
  const username = (botUsername || "PaalaAlertBot").replace(/^@/, "");
  return `https://t.me/${username}?start=${encodeURIComponent(startPayload)}`;
}
