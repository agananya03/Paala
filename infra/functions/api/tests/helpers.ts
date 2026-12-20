import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ApiDependencies } from "../src/deps.ts";
import type { FieldsRepository, RunsRepository, StepFunctionsInvoker } from "../src/repository/types.ts";
import type { CheckinItem, FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../src/types.ts";

export class FakeFieldsRepository {
  fields = new Map<string, FieldRecord>();

  async listOwned(ownerId: string) {
    return [...this.fields.values()].filter(f => f.ownerId === ownerId)
      .map(({fieldId, name, createdAt}) => ({fieldId, name, createdAt}));
  }

  async putField(field: FieldRecord): Promise<void> {
    this.fields.set(field.fieldId, structuredClone(field));
  }

  async getField(fieldId: string): Promise<FieldRecord | null> {
    const field = this.fields.get(fieldId);
    return field ? structuredClone(field) : null;
  }
}

export class FakeRunsRepository {
  items: RunItem[] = [];
  latestLive = new Map<string, ModelOutput | null>();
  statusUpdates: Array<{ fieldId: string; runKey: string; status: string; error?: string }> = [];

  async putRunItem(item: RunItem): Promise<void> {
    this.items.push(structuredClone(item));
  }

  async updateRunStatus(fieldId: string, runKey: string, status: string, error?: string): Promise<void> {
    this.statusUpdates.push({ fieldId, runKey, status, error });
    const found = this.items.find((i) => i.fieldId === fieldId && i.runKey === runKey);
    if (found) {
      found.status = status;
      if (error !== undefined) found.error = error;
    }
  }

  async getLatestLiveOutput(fieldId: string): Promise<ModelOutput | null> {
    if (this.latestLive.has(fieldId)) return this.latestLive.get(fieldId) ?? null;
    return null;
  }

  async listLiveRuns(fieldId: string, limit: number): Promise<RunItem[]> {
    return this.items
      .filter((i) => i.fieldId === fieldId && i.runKey.startsWith("live#") && i.status === "SUCCEEDED" && typeof i.output === "string")
      .sort((a, b) => (a.runKey < b.runKey ? 1 : -1))
      .slice(0, limit)
      .map((i) => structuredClone(i));
  }

  async listReplayRuns(fieldId: string, night: string): Promise<RunItem[]> {
    return this.items
      .filter((i) => i.fieldId === fieldId && i.runKey.startsWith(`replay#${night}#`))
      .map((i) => structuredClone(i));
  }

  async getRunByRunId(runId: string): Promise<RunItem | null> {
    const found = this.items.find((i) => i.runId === runId);
    return found ? structuredClone(found) : null;
  }

  async scanRuns(): Promise<RunItem[]> {
    return structuredClone(this.items);
  }
}

export class FakeCheckinsRepository {
  items: CheckinItem[] = [];

  async recordObservation(item: CheckinItem) {
    const prev = this.items.find(i => i.fieldId === item.fieldId && i.alertKey === item.alertKey);
    if (prev?.answers?.frost) return false;
    if (prev) Object.assign(prev, item);
    else this.items.push(item);
    return true;
  }

  async listCheckins(fieldId: string): Promise<CheckinItem[]> {
    return this.items.filter((i) => i.fieldId === fieldId).map((i) => structuredClone(i));
  }
}

export class FakeStepFunctionsInvoker {
  calls: ReplayStartInput[] = [];
  error: Error | null = null;

  async startReplay(input: ReplayStartInput): Promise<void> {
    this.calls.push(structuredClone(input));
    if (this.error) throw this.error;
  }
}

export class FakeVoiceInvoker {
  calls: string[] = [];
  result: { status: string; reason?: string } = { status: "called" };

  async testCall(fieldId: string) {
    this.calls.push(fieldId);
    return this.result;
  }
}

export class FakeChatInvoker {
  calls: any[] = [];
  error: Error | null = null;
  result = { answer: "Frost is likely tonight.", source: "bedrock", grounding: { tonight: true, demo: false }, guard: null };

  async ask(input: any) {
    this.calls.push(input);
    if (this.error) throw this.error;
    return this.result as any;
  }
}

export function makeDeps(overrides: Partial<ApiDependencies> = {}): ApiDependencies & {
  fields: FakeFieldsRepository;
  runs: FakeRunsRepository;
  checkins: FakeCheckinsRepository;
  sfn: FakeStepFunctionsInvoker;
  voice: FakeVoiceInvoker;
  chat: FakeChatInvoker;
} {
  const fields = (overrides.fields as FakeFieldsRepository) || new FakeFieldsRepository();
  fields.fields.set("f_7Kx2ab", {
    ...validFieldBody, fieldId: "f_7Kx2ab", ownerId: "owner-a", lang: "hi", crop: "mustard",
    powerStart: "18:00", powerEnd: "23:00", active: true, createdAt: "2026-12-17T12:00:00Z",
  });
  const runs = (overrides.runs as FakeRunsRepository) || new FakeRunsRepository();
  const sfn = (overrides.sfn as FakeStepFunctionsInvoker) || new FakeStepFunctionsInvoker();
  const checkins = (overrides.checkins as FakeCheckinsRepository) || new FakeCheckinsRepository();
  const voice = (overrides.voice as FakeVoiceInvoker) || new FakeVoiceInvoker();
  const chat = (overrides.chat as FakeChatInvoker) || new FakeChatInvoker();
  return {
    fields,
    runs,
    checkins,
    sfn,
    voice,
    chat,
    config: overrides.config || {
      fieldsTable: "paala-fields",
      runsTable: "paala-runs",
      alertsTable: "paala-alerts",
      stateMachineArn: "arn:aws:states:ap-south-1:123:stateMachine:paala-pipeline",
      telegramBotUsername: "PaalaAlertBot",
      voiceFunction: "paala-voice",
      chatFunction: "paala-chat",
    },
    clock: overrides.clock || (() => new Date("2026-12-18T10:00:00Z")),
  };
}

export function apiEvent(
  routeKey: string,
  options: { body?: unknown; pathParameters?: Record<string, string>; rawBody?: string; owner?: string } = {},
) {
  const method = routeKey.split(" ")[0];
  return {
    routeKey,
    requestContext: { authorizer: { jwt: { claims: { sub: options.owner ?? "owner-a", token_use: "access" } } }, http: { method, path: "/" } },
    pathParameters: options.pathParameters || {},
    body:
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : null,
    isBase64Encoded: false,
  };
}

export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

export function modelSample(): ModelOutput {
  const raw = readFileSync(`${REPO_ROOT}fixtures/model_output_sample.json`, "utf-8");
  return JSON.parse(raw) as ModelOutput;
}

export const validFieldBody = {
  name: "Rameshwar's field",
  lat: 27.99,
  lon: 74.95,
  crop: "mustard",
  sowingDate: "2025-11-05",
  powerWindow: { start: "18:00", end: "23:00" },
  lang: "hi",
  email: "farmer@example.com",
};
