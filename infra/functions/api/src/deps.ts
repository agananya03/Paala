import type { ApiConfig } from "./config.ts";
import type { ChatInvoker, CheckinsRepository, FieldsRepository, RunsRepository, StepFunctionsInvoker, VoiceInvoker } from "./repository/types.ts";

export interface ApiDependencies {
  fields: FieldsRepository;
  runs: RunsRepository;
  checkins: CheckinsRepository;
  sfn: StepFunctionsInvoker;
  voice: VoiceInvoker;
  chat: ChatInvoker;
  config: ApiConfig;
  clock?: () => Date;
}
