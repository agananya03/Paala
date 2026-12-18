import liveModelJson from "../mocks/model-output-live.json";
import replayModelJson from "../mocks/model-output-replay.json";
import type {
  CreateFieldRequest,
  FieldCreatedResponse,
  FieldRecord,
  ModelOutput,
  ReplayAcceptedResponse,
  ReplayRequest,
  RunResponse,
} from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

function useMocks(): boolean {
  const value = process.env.NEXT_PUBLIC_USE_MOCKS;
  return value === "1" || value === "true";
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const code = payload?.error?.code || "request_failed";
    const message = payload?.error?.message || `Request failed (${response.status})`;
    throw new ApiError(response.status, code, message);
  }
  return payload as T;
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  const externalSignal = init?.signal;
  const abortFromCaller = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", abortFromCaller, { once: true });
  if (externalSignal?.aborted) abortFromCaller();
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch {
    if (externalSignal?.aborted) {
      throw new ApiError(0, "request_cancelled", "The request was cancelled");
    }
    if (controller.signal.aborted) {
      throw new ApiError(0, "request_timeout", "The Paala API request timed out");
    }
    throw new ApiError(0, "network_error", "Could not reach the Paala API");
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchWithTimeout(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  return parseResponse<T>(response);
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const liveMock = liveModelJson as unknown as ModelOutput;
const replayMock = replayModelJson as unknown as ModelOutput;

const mockField: FieldRecord = {
  fieldId: liveMock.fieldId,
  name: "Rameshwar's field",
  lat: 27.99,
  lon: 74.95,
  crop: "mustard",
  sowingDate: "2026-10-26",
  powerStart: "18:00",
  powerEnd: "23:00",
  lang: "hi",
  email: "farmer@example.com",
  createdAt: "2026-12-18T15:30:00+05:30",
  active: true,
  telegramLinked: true,
};

interface MockRun {
  runId: string;
  fieldId: string;
  night: string;
  polls: number;
  output: ModelOutput;
}

const mockRuns = new Map<string, MockRun>();

function mockRunId(): string {
  return `r_mock${Math.random().toString(36).slice(2, 8)}`;
}

export async function createField(body: CreateFieldRequest): Promise<FieldCreatedResponse> {
  if (useMocks()) {
    await delay(150);
    const fieldId = "f_7Kx2ab";
    const encodedFieldId = btoa(fieldId)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
    const mockStartPayload = `${encodedFieldId}_${"M".repeat(32)}`;
    return {
      fieldId,
      telegramLink: `https://t.me/PaalaAlertBot?start=${encodeURIComponent(mockStartPayload)}`,
    };
  }
  return request<FieldCreatedResponse>("/fields", { method: "POST", body: JSON.stringify(body) });
}

export async function getField(fieldId: string): Promise<FieldRecord> {
  if (useMocks()) {
    await delay(100);
    if (!/^f_[A-Za-z0-9_-]{4,21}$/.test(fieldId)) {
      throw new ApiError(404, "field_not_found", "Field not found");
    }
    return { ...mockField, fieldId };
  }
  return request<FieldRecord>(`/fields/${encodeURIComponent(fieldId)}`);
}

export async function getTonight(fieldId: string): Promise<ModelOutput | null> {
  if (useMocks()) {
    await delay(150);
    if (fieldId === "f_pending") return null;
    return { ...liveMock, fieldId };
  }
  const response = await fetchWithTimeout(`${API_URL}/fields/${encodeURIComponent(fieldId)}/tonight`);
  if (response.status === 404) {
    const payload = await response.json().catch(() => null);
    if (payload?.status === "pending") return null;
  }
  return parseResponse<ModelOutput>(response);
}

export async function createReplay(body: ReplayRequest): Promise<ReplayAcceptedResponse> {
  if (useMocks()) {
    await delay(150);
    const runId = mockRunId();
    const fieldId = body.fieldId || "f_replay01";
    const output: ModelOutput = {
      ...replayMock,
      fieldId,
      night: body.night,
      observed: replayMock.observed || { minT2m: 4.9, source: "ERA5" },
    };
    mockRuns.set(runId, { runId, fieldId, night: body.night, polls: 0, output });
    return { runId, status: "RUNNING" };
  }
  return request<ReplayAcceptedResponse>("/replay", { method: "POST", body: JSON.stringify(body) });
}

export async function getRun(runId: string): Promise<RunResponse> {
  if (useMocks()) {
    await delay(100);
    const run = mockRuns.get(runId);
    if (!run) throw new ApiError(404, "run_not_found", "Run not found");
    run.polls += 1;
    if (run.polls < 2) {
      return {
        runId: run.runId,
        fieldId: run.fieldId,
        mode: "replay",
        night: run.night,
        status: "RUNNING",
      };
    }
    return {
      runId: run.runId,
      fieldId: run.fieldId,
      mode: "replay",
      night: run.night,
      status: "SUCCEEDED",
      level: run.output.summary.level,
      risk: run.output.summary.risk,
      output: run.output,
      observed: run.output.observed,
    };
  }
  return request<RunResponse>(`/runs/${encodeURIComponent(runId)}`);
}

export async function getHealth(): Promise<{ ok: boolean; lastLiveRun: unknown }> {
  if (useMocks()) {
    await delay(100);
    return { ok: true, lastLiveRun: { runId: liveMock.runId, night: liveMock.night, issuedAt: liveMock.issuedAt, level: liveMock.summary.level } };
  }
  return request<{ ok: boolean; lastLiveRun: unknown }>("/health");
}
