import type { CheckinItem, FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../types.ts";
import type { ChatInput, ChatInvoker, ChatResult, CheckinsRepository, FieldsRepository, RunsRepository, StepFunctionsInvoker, VoiceInvoker, VoiceResult } from "./types.ts";

// AWS SDK v3 clients are imported lazily so handler unit tests run without
// installing/bundling AWS clients.

type DocClient = {
  send(command: unknown): Promise<any>;
};

let sharedDocClient: Promise<DocClient> | null = null;

async function getDocClient(): Promise<DocClient> {
  if (!sharedDocClient) {
    sharedDocClient = (async () => {
      const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
      const { DynamoDBDocumentClient } = await import("@aws-sdk/lib-dynamodb");
      const base = new DynamoDBClient({});
      return DynamoDBDocumentClient.from(base, {
        marshallOptions: { removeUndefinedValues: true },
      }) as unknown as DocClient;
    })();
  }
  return sharedDocClient;
}

export class AwsFieldsRepository implements FieldsRepository {
  async listOwned(ownerId: string) {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const result = [];
    let cursor;
    do {
      const page = await client.send(new QueryCommand({
        TableName: this.tableName, IndexName: "byOwner",
        KeyConditionExpression: "ownerId = :owner",
        ExpressionAttributeValues: { ":owner": ownerId },
        ExclusiveStartKey: cursor,
      }));
      for (const { fieldId, name, createdAt } of (page.Items || []) as FieldRecord[]) {
        result.push({ fieldId, name, createdAt });
      }
      cursor = page.LastEvaluatedKey;
    } while (cursor);
    return result;
  }

  tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  async putField(field: FieldRecord): Promise<void> {
    const { PutCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    // Do not overwrite another owner's field or restore a consumed Telegram link.
    const linked = field.telegramChatId != null;
    await client.send(new PutCommand({
      TableName: this.tableName, Item: field,
      ConditionExpression: "attribute_not_exists(fieldId) OR (ownerId = :owner AND " +
        (linked ? "telegramChatId = :chat)" : "attribute_not_exists(telegramChatId))"),
      ExpressionAttributeValues: { ":owner": field.ownerId, ...(linked ? { ":chat": field.telegramChatId } : {}) },
    }));
  }

  async getField(fieldId: string): Promise<FieldRecord | null> {
    const { GetCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const response = await client.send(
      new GetCommand({ TableName: this.tableName, Key: { fieldId } }),
    );
    return response.Item ? (response.Item as FieldRecord) : null;
  }
}

function parseOutput(raw: unknown): ModelOutput {
  if (typeof raw !== "string") throw new Error("run output is not a JSON string");
  const parsed = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) throw new Error("run output is not an object");
  return parsed as ModelOutput;
}

export class AwsRunsRepository implements RunsRepository {
  tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  async putRunItem(item: RunItem): Promise<void> {
    const { PutCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    await client.send(new PutCommand({ TableName: this.tableName, Item: item }));
  }

  async updateRunStatus(fieldId: string, runKey: string, status: string, error?: string): Promise<void> {
    const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const names: Record<string, string> = { "#status": "status" };
    const values: Record<string, unknown> = { ":status": status };
    let expression = "SET #status = :status";
    if (error !== undefined) {
      names["#error"] = "error";
      values[":error"] = error;
      expression += ", #error = :error";
    }
    await client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { fieldId, runKey },
        UpdateExpression: expression,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }),
    );
  }

  async getLatestLiveOutput(fieldId: string): Promise<ModelOutput | null> {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "fieldId = :fieldId AND begins_with(runKey, :prefix)",
          ExpressionAttributeValues: { ":fieldId": fieldId, ":prefix": "live#" },
          ScanIndexForward: false,
          Limit: 25,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      for (const item of (response.Items || []) as RunItem[]) {
        if (item.status === "SUCCEEDED" && typeof item.output === "string") {
          return parseOutput(item.output);
        }
      }
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return null;
  }

  async listLiveRuns(fieldId: string, limit: number): Promise<RunItem[]> {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const out: RunItem[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "fieldId = :fieldId AND begins_with(runKey, :prefix)",
          ExpressionAttributeValues: { ":fieldId": fieldId, ":prefix": "live#" },
          ScanIndexForward: false,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      for (const item of (response.Items || []) as RunItem[]) {
        if (item.status === "SUCCEEDED" && typeof item.output === "string") out.push(item);
        if (out.length >= limit) return out;
      }
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return out;
  }

  async getRunByRunId(runId: string): Promise<RunItem | null> {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const response = await client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "byRunId",
        KeyConditionExpression: "runId = :runId",
        ExpressionAttributeValues: { ":runId": runId },
        Limit: 1,
      }),
    );
    const items = (response.Items || []) as RunItem[];
    return items.length ? items[0] : null;
  }

  async listReplayRuns(fieldId: string, night: string): Promise<RunItem[]> {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const items: RunItem[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "fieldId = :fieldId AND begins_with(runKey, :prefix)",
          ExpressionAttributeValues: { ":fieldId": fieldId, ":prefix": `replay#${night}#` },
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      items.push(...((response.Items || []) as RunItem[]));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return items;
  }

  async scanRuns(): Promise<RunItem[]> {
    const { ScanCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const items: RunItem[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new ScanCommand({
          TableName: this.tableName,
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      items.push(...((response.Items || []) as RunItem[]));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return items;
  }
}

export class AwsCheckinsRepository implements CheckinsRepository {
  tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  async recordObservation(item: CheckinItem): Promise<boolean> {
    const { UpdateCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    try {
      await client.send(new UpdateCommand({
        TableName: this.tableName,
        Key: { fieldId: item.fieldId, alertKey: item.alertKey },
        ConditionExpression: "attribute_not_exists(answers.frost)",
        UpdateExpression: "SET answers = :answers, #step = :done, night = :night, answeredAt = :now, " +
            "#kind = :kind, lang = if_not_exists(lang, :lang), alertLevel = if_not_exists(alertLevel, :level), " +
            "photoFileIds = if_not_exists(photoFileIds, :photos)",
        ExpressionAttributeNames: { "#step": "step", "#kind": "kind" },
        ExpressionAttributeValues: {
          ":answers": item.answers, ":done": "done", ":night": item.night, ":now": item.answeredAt,
            ":kind": item.kind, ":lang": item.lang, ":level": item.alertLevel, ":photos": item.photoFileIds,
        },
      }));
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === "ConditionalCheckFailedException") return false;
      throw error;
    }
  }

  async listCheckins(fieldId: string): Promise<CheckinItem[]> {
    const { QueryCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    const out: CheckinItem[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new QueryCommand({
          TableName: this.tableName,
          ConsistentRead: true,
          KeyConditionExpression: "fieldId = :fieldId AND begins_with(alertKey, :prefix)",
          ExpressionAttributeValues: { ":fieldId": fieldId, ":prefix": "checkin#" },
          ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
        }),
      );
      out.push(...((response.Items || []) as CheckinItem[]));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);
    return out;
  }
}

export class AwsStepFunctionsInvoker implements StepFunctionsInvoker {
  stateMachineArn: string;

  constructor(stateMachineArn: string) {
    this.stateMachineArn = stateMachineArn;
  }

  async startReplay(input: ReplayStartInput): Promise<void> {
    if (!this.stateMachineArn) throw new Error("STATE_MACHINE_ARN is not configured");
    const { SFNClient, StartExecutionCommand } = await import("@aws-sdk/client-sfn");
    const client = new SFNClient({});
    await client.send(
      new StartExecutionCommand({
        stateMachineArn: this.stateMachineArn,
        input: JSON.stringify(input),
      }),
    );
  }
}

export class AwsVoiceInvoker implements VoiceInvoker {
  functionName: string;

  constructor(functionName: string) {
    this.functionName = functionName;
  }

  async testCall(fieldId: string): Promise<VoiceResult> {
    if (!this.functionName) return { status: "failed", reason: "voice_not_configured" };
    const { LambdaClient, InvokeCommand } = await import("@aws-sdk/client-lambda");
    const client = new LambdaClient({});
    const out = await client.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        InvocationType: "RequestResponse",
        Payload: new TextEncoder().encode(JSON.stringify({ action: "test_call", fieldId })),
      }),
    );
    if (out.FunctionError || !out.Payload) return { status: "failed", reason: out.FunctionError || "empty" };
    return JSON.parse(new TextDecoder().decode(out.Payload)) as VoiceResult;
  }
}

export class AwsChatInvoker implements ChatInvoker {
  functionName: string;

  constructor(functionName: string) {
    this.functionName = functionName;
  }

  async ask(input: ChatInput): Promise<ChatResult> {
    if (!this.functionName) throw new Error("CHAT_FUNCTION is not configured");
    const { LambdaClient, InvokeCommand } = await import("@aws-sdk/client-lambda");
    const client = new LambdaClient({});
    const out = await client.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        InvocationType: "RequestResponse",
        Payload: new TextEncoder().encode(JSON.stringify(input)),
      }),
    );
    if (out.FunctionError || !out.Payload) throw new Error(`chat function failed: ${out.FunctionError || "empty"}`);
    return JSON.parse(new TextDecoder().decode(out.Payload)) as ChatResult;
  }
}
