import type { ApiDependencies } from "../deps.ts";
import { randomBytes } from "node:crypto";
import { ownedField } from "../access.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { generateFieldId, telegramLink } from "../ids.ts";
import { istIsoNow } from "../time.ts";
import type { FieldRecord } from "../types.ts";
import { validateCreateField, validateFieldId, validateUpdateField } from "../validation.ts";

export async function createField(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const data = validateCreateField(request.body);
  const fieldId = generateFieldId();
  const telegramCode = randomBytes(16).toString("hex");
  const field: FieldRecord = {
    ownerId: request.ownerId,
    telegramCode,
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
    ...(data.phone ? { phone: data.phone, callOptIn: data.callOptIn === true } : {}),
    createdAt: istIsoNow((deps.clock || (() => new Date()))()),
    active: true,
  };
  await deps.fields.putField(field);
  return jsonResponse(201, {
    fieldId,
    telegramLink: telegramLink(fieldId, deps.config.telegramBotUsername, telegramCode),
  });
}

export async function listFields(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fields = await deps.fields.listOwned(request.ownerId);
  return jsonResponse(200, { fields });
}

function publicField(field: FieldRecord, bot: string) {
  return {
    fieldId: field.fieldId,
    name: field.name,
    lat: field.lat,
    lon: field.lon,
    crop: field.crop,
    sowingDate: field.sowingDate,
    powerStart: field.powerStart,
    powerEnd: field.powerEnd,
    lang: field.lang,
    ...(field.email ? { email: field.email } : {}),
    ...(field.phone ? { phone: field.phone } : {}),
    callOptIn: field.callOptIn === true,
    createdAt: field.createdAt,
    active: field.active,
    telegramLinked: field.telegramChatId !== undefined && field.telegramChatId !== null,
    ...(typeof field.telegramCode === "string" && !field.telegramChatId
      ? { telegramLink: telegramLink(field.fieldId, bot, field.telegramCode) } : {}),
  };
}

export async function getField(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const field = await ownedField(request, deps, fieldId);
  return jsonResponse(200, publicField(field, deps.config.telegramBotUsername));
}

export async function updateField(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const changes = validateUpdateField(request.body);
  const field = await ownedField(request, deps, fieldId);

  const next: FieldRecord = { ...field };
  if (changes.name !== undefined) next.name = changes.name;
  if (changes.sowingDate !== undefined) next.sowingDate = changes.sowingDate;
  if (changes.powerWindow) {
    next.powerStart = changes.powerWindow.start;
    next.powerEnd = changes.powerWindow.end;
  }
  if (changes.lang !== undefined) next.lang = changes.lang;
  if (changes.email !== undefined) {
    if (changes.email === null) delete next.email;
    else next.email = changes.email;
  }
  if (changes.phone !== undefined) {
    if (changes.phone === null) {
      delete next.phone;
      next.callOptIn = false; // no number, no calls
    } else next.phone = changes.phone;
  }
  if (changes.callOptIn !== undefined) {
    if (changes.callOptIn && !next.phone) {
      throw new HttpError(400, "validation_error", "add a phone number before turning calls on");
    }
    next.callOptIn = changes.callOptIn;
  }
  await deps.fields.putField(next);
  return jsonResponse(200, publicField(next, deps.config.telegramBotUsername));
}
