import { CROPS, LANGS, type CreateFieldRequest, type Crop, type Lang, type PowerWindow, type UpdateFieldRequest } from "./types.ts";
import { HttpError } from "./http.ts";

export const FIELD_ID_RE = /^f_[A-Za-z0-9_-]{4,21}$/;
export const RUN_ID_RE = /^r_[A-Za-z0-9_-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// E.164: + then 8-15 digits, no leading zero (e.g. +919876543210).
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export interface ValidatedReplayRequest {
  fieldId?: string;
  night: string;
  powerWindow?: PowerWindow;
  lat?: number;
  lon?: number;
  crop?: Crop;
  sowingDate?: string;
  name?: string;
  lang?: Lang;
}

function invalid(message: string): never {
  throw new HttpError(400, "validation_error", message);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateName(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) invalid("name must be a non-empty string");
  const name = value.trim();
  if (name.length > 120) invalid("name must be at most 120 characters");
  return name;
}

function validateLatLon(lat: unknown, lon: unknown): [number, number] {
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    invalid("lat must be a number between -90 and 90");
  }
  if (typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    invalid("lon must be a number between -180 and 180");
  }
  return [lat, lon];
}

function validateCrop(value: unknown): Crop {
  if (typeof value !== "string" || !(CROPS as readonly string[]).includes(value)) {
    invalid("crop must be one of mustard, potato, chickpea, wheat");
  }
  return value as Crop;
}

function validateDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !DATE_RE.test(value)) invalid(`${field} must be YYYY-MM-DD`);
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    invalid(`${field} must be a valid date`);
  }
  return value;
}

function validateTime(value: unknown, field: string): string {
  if (typeof value !== "string" || !TIME_RE.test(value)) invalid(`${field} must be HH:MM`);
  return value;
}

function validatePowerWindow(value: unknown): PowerWindow {
  if (!isRecord(value)) invalid("powerWindow must be an object with start and end");
  return {
    start: validateTime(value.start, "powerWindow.start"),
    end: validateTime(value.end, "powerWindow.end"),
  };
}

function validateLang(value: unknown): Lang {
  if (typeof value !== "string" || !(LANGS as readonly string[]).includes(value)) {
    invalid("lang must be hi or en");
  }
  return value as Lang;
}

function validateOptionalEmail(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !EMAIL_RE.test(value)) invalid("email must be a valid email");
  return value;
}

export function validateCreateField(body: unknown): CreateFieldRequest {
  if (!isRecord(body)) invalid("request body must be a JSON object");
  const name = validateName(body.name);
  const [lat, lon] = validateLatLon(body.lat, body.lon);
  const crop = validateCrop(body.crop);
  const sowingDate = validateDate(body.sowingDate, "sowingDate");
  const powerWindow = validatePowerWindow(body.powerWindow);
  const lang = body.lang === undefined ? "hi" : validateLang(body.lang);
  const email = validateOptionalEmail(body.email);
  const phone = validateOptionalPhone(body.phone);
  if (body.callOptIn !== undefined && typeof body.callOptIn !== "boolean") invalid("callOptIn must be true or false");
  if (body.callOptIn === true && !phone) invalid("add a phone number before turning calls on");
  return {
    name, lat, lon, crop, sowingDate, powerWindow, lang,
    ...(email ? { email } : {}),
    ...(phone ? { phone, callOptIn: body.callOptIn === true } : {}),
  };
}

function validateOptionalPhone(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !PHONE_RE.test(value)) invalid("phone must be E.164, e.g. +919876543210");
  return value;
}

const UPDATABLE = new Set(["name", "sowingDate", "powerWindow", "lang", "email", "phone", "callOptIn"]);

export function validateUpdateField(body: unknown): UpdateFieldRequest {
  if (!isRecord(body)) invalid("request body must be a JSON object");
  const unknown = Object.keys(body).filter((k) => !UPDATABLE.has(k));
  if (unknown.length) invalid(`cannot update: ${unknown.join(", ")}`);
  if (!Object.keys(body).length) invalid("nothing to update");
  const out: UpdateFieldRequest = {};
  if (body.name !== undefined) out.name = validateName(body.name);
  if (body.sowingDate !== undefined) out.sowingDate = validateDate(body.sowingDate, "sowingDate");
  if (body.powerWindow !== undefined) out.powerWindow = validatePowerWindow(body.powerWindow);
  if (body.lang !== undefined) out.lang = validateLang(body.lang);
  if (body.email !== undefined) out.email = body.email === null || body.email === "" ? null : validateOptionalEmail(body.email)!;
  if (body.phone !== undefined) {
    out.phone = validateOptionalPhone(body.phone) ?? null;
  }
  if (body.callOptIn !== undefined) {
    if (typeof body.callOptIn !== "boolean") invalid("callOptIn must be true or false");
    out.callOptIn = body.callOptIn;
  }
  return out;
}

export function validateFieldId(value: unknown): string {
  if (typeof value !== "string" || !FIELD_ID_RE.test(value)) invalid("invalid fieldId");
  return value;
}

export function validateRunId(value: unknown): string {
  if (typeof value !== "string" || !RUN_ID_RE.test(value)) invalid("invalid runId");
  return value;
}

export function validateReplayRequest(body: unknown): ValidatedReplayRequest {
  if (!isRecord(body)) invalid("request body must be a JSON object");
  const night = validateDate(body.night, "night");

  if (body.fieldId !== undefined) {
    const fieldId = validateFieldId(body.fieldId);
    const powerWindow = body.powerWindow === undefined ? undefined : validatePowerWindow(body.powerWindow);
    return { fieldId, night, ...(powerWindow ? { powerWindow } : {}) };
  }

  const [lat, lon] = validateLatLon(body.lat, body.lon);
  const crop = validateCrop(body.crop);
  const sowingDate = validateDate(body.sowingDate, "sowingDate");
  const powerWindow = validatePowerWindow(body.powerWindow);
  const name = body.name === undefined ? undefined : validateName(body.name);
  const lang = body.lang === undefined ? "hi" : validateLang(body.lang);
  return {
    night,
    lat,
    lon,
    crop,
    sowingDate,
    powerWindow,
    ...(name ? { name } : {}),
    lang,
  };
}

export interface ValidatedChatRequest {
  question: string;
  lang: "hi" | "en";
  history: { role: "user" | "assistant"; text: string }[];
}

/** Ask Paala: a question of 1-500 characters, hi/en, and at most 6 earlier turns of 500 characters. */
export function validateChatRequest(body: unknown): ValidatedChatRequest {
  if (!isRecord(body)) invalid("request body must be a JSON object");
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 500) invalid("question must be 1-500 characters");
  const lang = body.lang === "en" ? "en" : body.lang === undefined || body.lang === "hi" ? "hi" : invalid("lang must be hi or en");
  const raw = body.history === undefined ? [] : body.history;
  if (!Array.isArray(raw) || raw.length > 6) invalid("history must be a list of at most 6 turns");
  const history = raw.map((turn) => {
    if (!isRecord(turn) || (turn.role !== "user" && turn.role !== "assistant") ||
        typeof turn.text !== "string" || !turn.text.trim() || turn.text.length > 500) {
      invalid("each history turn needs role user|assistant and text of 1-500 characters");
    }
    return { role: turn.role as "user" | "assistant", text: turn.text.trim() };
  });
  return { question, lang, history };
}
