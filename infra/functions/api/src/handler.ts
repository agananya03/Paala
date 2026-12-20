import { loadConfig } from "./config.ts";
import type { ApiDependencies } from "./deps.ts";
import { routeEvent } from "./router.ts";
import {
  AwsChatInvoker,
  AwsCheckinsRepository,
  AwsFieldsRepository,
  AwsRunsRepository,
  AwsStepFunctionsInvoker,
  AwsVoiceInvoker,
} from "./repository/aws.ts";

export async function createAwsDependencies(): Promise<ApiDependencies> {
  const config = loadConfig();
  return {
    fields: new AwsFieldsRepository(config.fieldsTable),
    runs: new AwsRunsRepository(config.runsTable),
    checkins: new AwsCheckinsRepository(config.alertsTable),
    sfn: new AwsStepFunctionsInvoker(config.stateMachineArn),
    voice: new AwsVoiceInvoker(config.voiceFunction),
    chat: new AwsChatInvoker(config.chatFunction),
    config,
  };
}

export async function lambdaHandler(event: unknown, _context?: unknown) {
  const deps = await createAwsDependencies();
  return routeEvent(event, deps);
}

export const handler = lambdaHandler;
