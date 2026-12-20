export interface ApiConfig {
  fieldsTable: string;
  runsTable: string;
  alertsTable: string;
  stateMachineArn: string;
  telegramBotUsername: string;
  voiceFunction: string;
  chatFunction: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return {
    fieldsTable: env.FIELDS_TABLE || "paala-fields",
    runsTable: env.RUNS_TABLE || "paala-runs",
    alertsTable: env.ALERTS_TABLE || "paala-alerts",
    stateMachineArn: env.STATE_MACHINE_ARN || "",
    telegramBotUsername: env.TELEGRAM_BOT_USERNAME || "PaalaAlertBot",
    voiceFunction: env.VOICE_FUNCTION || "",
    chatFunction: env.CHAT_FUNCTION || "",
  };
}
