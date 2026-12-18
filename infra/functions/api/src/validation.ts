import { CROPS, LANGS, type CreateFieldRequest, type Crop, type Lang, type PowerWindow } from "./types.ts";
import { HttpError } from "./http.ts";

export const FIELD_ID_RE = /^f_[A-Za-z0-9_-]{4,21}$/;
export const RUN_ID_RE = /^r_[A-Za-z0-9_-]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function isRecord(value: unknown): value is Record<string, unknown> {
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
  return { name, lat, lon, crop, sowingDate, powerWindow, lang, ...(email ? { email } : {}) };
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
