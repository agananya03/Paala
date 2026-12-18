import type { ApiConfig } from "./config.ts";
import type { FieldsRepository, RunsRepository, StepFunctionsInvoker } from "./repository/types.ts";

export interface ApiDependencies {
  fields: FieldsRepository;
  runs: RunsRepository;
  sfn: StepFunctionsInvoker;
  config: ApiConfig;
  clock?: () => Date;
}
