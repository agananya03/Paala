export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface ParsedRequest {
  ownerId: string;
  routeKey: string;
  method: string;
  path: string;
  pathParams: Record<string, string>;
  body: unknown;
}

export interface ApiGatewayV2Event {
  routeKey?: string;
  rawPath?: string;
  pathParameters?: Record<string, string> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    authorizer?: { jwt?: { claims?: Record<string, unknown> } };
    http?: { method?: string; path?: string };
  };
  headers?: Record<string, string> | null;
}

export function jsonResponse(statusCode: number, body: unknown): ApiResponse {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

export function errorResponse(error: HttpError): ApiResponse {
  const payload: Record<string, unknown> = {
    error: { code: error.code, message: error.message },
  };
  if (error.details !== undefined) {
    (payload.error as Record<string, unknown>).details = error.details;
  }
  return jsonResponse(error.status, payload);
}

export function parseBody(raw: unknown, isBase64Encoded?: boolean): unknown {
  if (raw === undefined || raw === null || raw === "") return null;
  let text: string;
  if (isBase64Encoded) {
    try {
      text = Buffer.from(String(raw), "base64").toString("utf-8");
    } catch {
      throw new HttpError(400, "invalid_body", "request body is not valid base64");
    }
  } else {
    text = String(raw);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json", "request body is not valid JSON");
  }
}

/** Routes API Gateway serves without the Farmer authorizer (template.yaml). */
export const PUBLIC_ROUTES = new Set(["GET /health", "POST /public/replay", "GET /public/runs/{runId}", "POST /public/chat"]);

/** Demo/no-auth deployment (template.yaml sets DEMO_NO_AUTH=1): all fields share one owner. */
export const DEMO_OWNER_ID = "demo-user";

export function demoNoAuth(): boolean {
  return process.env.DEMO_NO_AUTH === "1";
}

export function parseApiEvent(event: ApiGatewayV2Event): ParsedRequest {
  if (!event || typeof event !== "object") {
    throw new HttpError(400, "invalid_event", "invalid API event");
  }
  const method = event.requestContext?.http?.method || "";
  const path = event.rawPath || event.requestContext?.http?.path || "";
  const routeKey = event.routeKey || (method && path ? `${method} ${path}` : "");
  const pathParams = event.pathParameters || {};
  const body = parseBody(event.body, event.isBase64Encoded);
  // API Gateway validates issuer, audience, signature and expiry before invoking Lambda.
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  let ownerId = claims?.token_use === "access" && typeof claims.sub === "string" ? claims.sub : "";
  if (!ownerId && demoNoAuth()) ownerId = DEMO_OWNER_ID;
  if (!ownerId && !PUBLIC_ROUTES.has(routeKey)) {
    throw new HttpError(401, "unauthorized", "Sign in to Paala");
  }
  return { routeKey, method, path, pathParams, body, ownerId };
}
