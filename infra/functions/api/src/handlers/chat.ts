import type { ApiDependencies } from "../deps.ts";
import { ownedField } from "../access.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { validateChatRequest, validateFieldId } from "../validation.ts";
import type { ChatInput } from "../repository/types.ts";
import { freshTonight } from "./tonight.ts";

async function ask(input: ChatInput, deps: ApiDependencies): Promise<ApiResponse> {
  try {
    const result = await deps.chat.ask(input);
    const response = jsonResponse(200, result);
    response.headers["Cache-Control"] = "no-store";
    return response;
  } catch (error) {
    console.error("[api] chat failed", error instanceof Error ? error.name : "UnknownError");
    throw new HttpError(503, "chat_unavailable", "Ask Paala is not available right now");
  }
}

/** POST /fields/{fieldId}/chat: Ask Paala about the farmer's own field, grounded in tonight's fresh forecast. */
export async function fieldChat(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const field = await ownedField(request, deps, fieldId);
  const body = validateChatRequest(request.body);
  const output = await freshTonight(fieldId, deps);
  return ask({ ...body, fieldName: field.name, output, demo: false }, deps);
}

/** POST /public/chat: no sign-in; answers from the bundled past demo night (24-25 Jan 2026) and the guide. */
export async function publicChat(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const body = validateChatRequest(request.body);
  return ask({ ...body, output: null, demo: true }, deps);
}
