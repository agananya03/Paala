export type Crop = "mustard" | "potato" | "chickpea" | "wheat";
export type Lang = "hi" | "en";

export const CROPS: readonly Crop[] = ["mustard", "potato", "chickpea", "wheat"];
export const LANGS: readonly Lang[] = ["hi", "en"];

export interface PowerWindow {
  start: string;
  end: string;
}

export interface FieldRecord {
  fieldId: string;
  name: string;
  lat: number;
  lon: number;
  crop: Crop;
  sowingDate: string;
  powerStart: string;
  powerEnd: string;
  lang: Lang;
  email?: string;
  phone?: string;
  callOptIn?: boolean;
  telegramChatId?: number;
  createdAt: string;
  active: boolean;
  [key: string]: unknown;
}

/** PATCH /fields/{fieldId}: every key optional; email/phone null clears them. */
export interface UpdateFieldRequest {
  name?: string;
  sowingDate?: string;
  powerWindow?: PowerWindow;
  lang?: Lang;
  email?: string | null;
  phone?: string | null;
  callOptIn?: boolean;
}

/** A check-in item from paala-alerts (alertKey checkin#<night>). */
export interface CheckinItem {
  fieldId: string;
  alertKey: string;
  night: string;
  answers?: { frost?: string; action?: string; damage?: string };
  photoFileIds?: string[];
  [key: string]: unknown;
}

// acted: warned, farmer protected the crop and saw no frost, so we cannot tell whether frost would have come.
export type HistoryOutcome = "caught" | "false_alarm" | "acted" | "missed" | "quiet_ok" | "no_reply";

export interface HistoryNight {
  night: string;
  level: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  pFrostNight: number;
  minCanopy: number | null;
  coldestHour: string | null;
  actionType: string;
  latestStart: string | null;
  checkin: { frost?: string; action?: string; damage?: string; photos: number } | null;
  outcome: HistoryOutcome;
}

export interface CreateFieldRequest {
  name: string;
  lat: number;
  lon: number;
  crop: Crop;
  sowingDate: string;
  powerWindow: PowerWindow;
  lang?: Lang;
  email?: string;
  phone?: string;
  callOptIn?: boolean;
}

export interface RunItem {
  fieldId: string;
  runKey: string;
  runId: string;
  mode: string;
  night: string;
  status: string;
  level?: string;
  risk?: number;
  output?: string;
  observed?: string;
  error?: string;
  notifyError?: string;
  ttl?: number;
  [key: string]: unknown;
}

export interface ModelOutput {
  fieldId: string;
  mode: "live" | "replay";
  runId: string;
  issuedAt: string;
  stale: boolean;
  night: string;
  crop: Crop;
  summary: {
    minCanopy: number | null;
    coldestHour: string | null;
    frostOnset: string | null;
    frostHours: number;
    pFrostNight: number;
    risk: number;
    level: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  };
  action: {
    type: "NONE" | "WATCH" | "IRRIGATE_LIGHT" | "IRRIGATE_LIGHT_POWER_CONFLICT";
    latestStart: string | null;
    powerWindow: { start: string; end: string };
    reasonCodes: string[];
  };
  facts: Record<string, string>;
  observed: { minT2m: number; source: "ERA5" } | null;
  [key: string]: unknown;
}

export interface ReplayStartInput {
  mode: "replay";
  runId: string;
  night: string;
  field: {
    fieldId: string;
    name: string;
    lat: number;
    lon: number;
    crop: Crop;
    sowingDate: string;
    powerStart: string;
    powerEnd: string;
    lang: Lang;
  };
}
