import type { ApiDependencies } from "../deps.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { createTelegramLinkCredential, generateFieldId, telegramLink } from "../ids.ts";
import { istIsoNow } from "../time.ts";
import type { FieldRecord } from "../types.ts";
import { validateCreateField, validateFieldId } from "../validation.ts";

export async function createField(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const data = validateCreateField(request.body);
  const fieldId = generateFieldId();
  const telegramCredential = createTelegramLinkCredential(fieldId, (deps.clock || (() => new Date()))().getTime());
  const field: FieldRecord = {
    fieldId,
    name: data.name,
    lat: data.lat,
    lon: data.lon,
    crop: data.crop,
    sowingDate: data.sowingDate,
    powerStart: data.powerWindow.start,
    powerEnd: data.powerWindow.end,
    lang: data.lang || "hi",
    ...(data.email ? { email: data.email } : {}),
    telegramLinkTokenHash: telegramCredential.tokenHash,
    telegramLinkExpiresAt: telegramCredential.expiresAt,
    createdAt: istIsoNow((deps.clock || (() => new Date()))()),
    active: true,
  };
  await deps.fields.putField(field);
  return jsonResponse(201, {
    fieldId,
    telegramLink: telegramLink(telegramCredential.startPayload, deps.config.telegramBotUsername),
  });
}

export async function getField(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const field = await deps.fields.getField(fieldId);
  if (!field) {
    throw new HttpError(404, "field_not_found", "Field not found");
  }
  return jsonResponse(200, {
    fieldId: field.fieldId,
    name: field.name,
    lat: field.lat,
    lon: field.lon,
    crop: field.crop,
    sowingDate: field.sowingDate,
    powerStart: field.powerStart,
    powerEnd: field.powerEnd,
    lang: field.lang,
    // Email is delivery configuration, not needed by the UI; do not expose it
    // through this unauthenticated read endpoint.
    createdAt: field.createdAt,
    active: field.active,
    telegramLinked: field.telegramChatId !== undefined && field.telegramChatId !== null,
  });
}
