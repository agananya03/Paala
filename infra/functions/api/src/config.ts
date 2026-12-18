export interface ApiConfig {
  fieldsTable: string;
  runsTable: string;
  stateMachineArn: string;
  telegramBotUsername: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return {
    fieldsTable: env.FIELDS_TABLE || "paala-fields",
    runsTable: env.RUNS_TABLE || "paala-runs",
    stateMachineArn: env.STATE_MACHINE_ARN || "",
    telegramBotUsername: env.TELEGRAM_BOT_USERNAME || "PaalaAlertBot",
  };
}
