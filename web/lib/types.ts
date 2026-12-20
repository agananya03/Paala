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
  phone?: string;
  callOptIn?: boolean;
}

export interface UpdateFieldRequest {
  name?: string;
  sowingDate?: string;
  powerWindow?: PowerWindow;
  lang?: Lang;
  email?: string | null;
  phone?: string | null;
  callOptIn?: boolean;
}

export type HistoryOutcome = "caught" | "false_alarm" | "acted" | "missed" | "quiet_ok" | "no_reply";

export interface HistoryNight {
  night: string;
  level: Level;
  pFrostNight: number;
  minCanopy: number | null;
  coldestHour: string | null;
  actionType: string;
  latestStart: string | null;
  checkin: { frost?: string; action?: string; damage?: string; photos: number } | null;
  outcome: HistoryOutcome;
}

export interface HistoryResponse {
  fieldId: string;
  nights: HistoryNight[];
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
  phone?: string;
  callOptIn?: boolean;
  createdAt: string;
  active: boolean;
  telegramLinked: boolean;
  telegramLink?: string;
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
  /** Live runs since model contract v1.2: the next two nights and the soil-preparation advice. */
  outlook?: Outlook;
}

export interface OutlookNight {
  night: string;
  leadDays: number;
  minCanopy: number | null;
  coldestHour: string | null;
  pFrostNight: number;
  risk: number;
  level: Level;
}

export interface Outlook {
  nights: OutlookNight[];
  prepare: {
    type: "NONE" | "PREPARE_SOIL";
    forNight: string | null;
    byDate: string | null;
    level: "MEDIUM" | "HIGH" | null;
  };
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
  /** SUCCEEDED only from the public demo replay, when a recent finished run is reused. */
  status: "RUNNING" | "SUCCEEDED";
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

/** Ask Paala (contracts/openapi.yaml ChatRequest / ChatResponse). */
export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}
export interface ChatReply {
  answer: string;
  source: "bedrock" | "template";
  grounding: { tonight: boolean; demo: boolean; night?: string | null };
  guard: { passed: boolean; numbersFound: string[]; rejectedReason: string | null } | null;
}
