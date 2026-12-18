import type { FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../types.ts";

export interface FieldsRepository {
  putField(field: FieldRecord): Promise<void>;
  getField(fieldId: string): Promise<FieldRecord | null>;
}

export interface RunsRepository {
  putRunItem(item: RunItem): Promise<void>;
  updateRunStatus(fieldId: string, runKey: string, status: string, error?: string): Promise<void>;
  getLatestLiveOutput(fieldId: string): Promise<ModelOutput | null>;
  getRunByRunId(runId: string): Promise<RunItem | null>;
  scanRuns(): Promise<RunItem[]>;
}

export interface StepFunctionsInvoker {
  startReplay(input: ReplayStartInput): Promise<void>;
}
