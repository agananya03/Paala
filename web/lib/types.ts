export type Crop = "mustard" | "potato" | "chickpea" | "wheat";
export type Lang = "hi" | "en";
export type Level = "NONE" | "LOW" | "MEDIUM" | "HIGH";

export interface PowerWindow {
  start: string;
  end: string;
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

export interface FieldCreatedResponse {
  fieldId: string;
  telegramLink: string;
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
  createdAt: string;
  active: boolean;
  telegramLinked: boolean;
}

export interface HourlyPoint {
  time: string;
  t2m: number | null;
  deltaT: number | null;
  tCanopy: number | null;
  pFrost: number | null;
}

export interface ModelOutput {
  fieldId: string;
  mode: "live" | "replay";
  runId: string;
  issuedAt: string;
  stale: boolean;
  night: string;
  crop: Crop;
  stage: {
    name: string;
    gdd: number | null;
    das: number;
    weight: number;
  };
  hourly: HourlyPoint[];
  summary: {
    minCanopy: number | null;
    coldestHour: string | null;
    frostOnset: string | null;
    frostHours: number;
    pFrostNight: number;
    risk: number;
    level: Level;
  };
  action: {
    type: "NONE" | "WATCH" | "IRRIGATE_LIGHT" | "IRRIGATE_LIGHT_POWER_CONFLICT";
    latestStart: string | null;
    powerWindow: { start: string; end: string };
    reasonCodes: string[];
  };
  facts: Record<string, string>;
  observed: { minT2m: number; source: "ERA5" } | null;
  params: { dTmax: number; w0: number; soilBlend: number; sigma: number; bias: number; version: string };
  audioUrl?: string | null;
}

export interface ReplayRequest {
  fieldId?: string;
  lat?: number;
  lon?: number;
  crop?: Crop;
  sowingDate?: string;
  night: string;
  powerWindow?: PowerWindow;
  name?: string;
  lang?: Lang;
}

export interface ReplayAcceptedResponse {
  runId: string;
  status: "RUNNING";
}

export interface RunResponse {
  runId: string;
  fieldId: string;
  mode: "live" | "replay";
  night: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  level?: Level;
  risk?: number;
  output?: ModelOutput;
  observed?: { minT2m: number; source: "ERA5" } | null;
  error?: unknown;
  notifyError?: unknown;
}
