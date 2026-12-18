import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ApiDependencies } from "../src/deps.ts";
import type { FieldsRepository, RunsRepository, StepFunctionsInvoker } from "../src/repository/types.ts";
import type { FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../src/types.ts";

export class FakeFieldsRepository {
  fields = new Map<string, FieldRecord>();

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

  async getRunByRunId(runId: string): Promise<RunItem | null> {
    const found = this.items.find((i) => i.runId === runId);
    return found ? structuredClone(found) : null;
  }

  async scanRuns(): Promise<RunItem[]> {
    return structuredClone(this.items);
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

export function makeDeps(overrides: Partial<ApiDependencies> = {}): ApiDependencies & {
  fields: FakeFieldsRepository;
  runs: FakeRunsRepository;
  sfn: FakeStepFunctionsInvoker;
} {
  const fields = (overrides.fields as FakeFieldsRepository) || new FakeFieldsRepository();
  const runs = (overrides.runs as FakeRunsRepository) || new FakeRunsRepository();
  const sfn = (overrides.sfn as FakeStepFunctionsInvoker) || new FakeStepFunctionsInvoker();
  return {
    fields,
    runs,
    sfn,
    config: overrides.config || {
      fieldsTable: "paala-fields",
      runsTable: "paala-runs",
      stateMachineArn: "arn:aws:states:ap-south-1:123:stateMachine:paala-pipeline",
      telegramBotUsername: "PaalaAlertBot",
    },
    clock: overrides.clock || (() => new Date("2026-12-18T10:00:00Z")),
  };
}

export function apiEvent(
  routeKey: string,
  options: { body?: unknown; pathParameters?: Record<string, string>; rawBody?: string } = {},
) {
  const method = routeKey.split(" ")[0];
  return {
    routeKey,
    requestContext: { http: { method, path: "/" } },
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
