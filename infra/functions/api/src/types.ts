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
  telegramChatId?: number;
  telegramLinkTokenHash?: string;
  telegramLinkExpiresAt?: number;
  createdAt: string;
  active: boolean;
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
