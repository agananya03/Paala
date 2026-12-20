import type { CheckinItem, FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../types.ts";

export interface FieldsRepository {
  listOwned(ownerId: string): Promise<{ fieldId: string; name: string; createdAt: string }[]>;
  putField(field: FieldRecord): Promise<void>;
  getField(fieldId: string): Promise<FieldRecord | null>;
}

export interface RunsRepository {
  putRunItem(item: RunItem): Promise<void>;
  updateRunStatus(fieldId: string, runKey: string, status: string, error?: string): Promise<void>;
  getLatestLiveOutput(fieldId: string): Promise<ModelOutput | null>;
  /** Successful live runs, newest first, at most `limit` items. */
  listLiveRuns(fieldId: string, limit: number): Promise<RunItem[]>;
  getRunByRunId(runId: string): Promise<RunItem | null>;
  /** Replay runs of one field for one night, any order. */
  listReplayRuns(fieldId: string, night: string): Promise<RunItem[]>;
  scanRuns(): Promise<RunItem[]>;
}

export interface CheckinsRepository {
  /** Morning check-in items (alertKey checkin#...) for one field. */
  recordObservation(item: CheckinItem): Promise<boolean>;
  listCheckins(fieldId: string): Promise<CheckinItem[]>;
}

/** Result of the Voice Lambda's test_call action (alerts/functions/voice/handler.py). */
export interface VoiceResult {
  status: "called" | "no_phone" | "rate_limited" | "not_found" | "failed" | "invalid" | string;
  reason?: string;
}

export interface VoiceInvoker {
  testCall(fieldId: string): Promise<VoiceResult>;
}

/** What the website sends to Ask Paala, after validation. */
export interface ChatTurn { role: "user" | "assistant"; text: string }
export interface ChatInput {
  question: string;
  lang: "hi" | "en";
  history: ChatTurn[];
  fieldName?: string;
  output: ModelOutput | null;
  demo: boolean;
}
/** Reply of the Chat Lambda (alerts/functions/notify/chat.py). */
export interface ChatResult {
  answer: string;
  source: "bedrock" | "template";
  grounding: { tonight: boolean; demo: boolean; night?: string | null };
  guard: { passed: boolean; numbersFound: string[]; rejectedReason: string | null } | null;
}
export interface ChatInvoker {
  ask(input: ChatInput): Promise<ChatResult>;
}

export interface StepFunctionsInvoker {
  startReplay(input: ReplayStartInput): Promise<void>;
}
