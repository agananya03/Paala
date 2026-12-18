import type { FieldRecord, ModelOutput, ReplayStartInput, RunItem } from "../types.ts";
import type { FieldsRepository, RunsRepository, StepFunctionsInvoker } from "./types.ts";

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
  tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  async putField(field: FieldRecord): Promise<void> {
    const { PutCommand } = await import("@aws-sdk/lib-dynamodb");
    const client = await getDocClient();
    await client.send(new PutCommand({ TableName: this.tableName, Item: field }));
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
