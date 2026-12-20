import type { ApiDependencies } from "../deps.ts";
import { ownedField } from "../access.ts";
import { HttpError, jsonResponse, type ApiResponse, type ParsedRequest } from "../http.ts";
import { validateFieldId } from "../validation.ts";

// Twilio error 21219: the trial account may only call numbers verified in the Twilio console.
const TWILIO_UNVERIFIED = "21219";

/** POST /fields/{fieldId}/test-call: "Call me now" from Settings, so the farmer hears a Paala call. */
export async function startTestCall(request: ParsedRequest, deps: ApiDependencies): Promise<ApiResponse> {
  const fieldId = validateFieldId(request.pathParams.fieldId);
  const field = await ownedField(request, deps, fieldId);
  if (!field.phone) throw new HttpError(409, "no_phone", "Add a phone number in Settings first");

  const result = await deps.voice.testCall(fieldId);
  switch (result.status) {
    case "called":
      return jsonResponse(202, { status: "calling" });
    case "no_phone":
      throw new HttpError(409, "no_phone", "Add a phone number in Settings first");
    case "rate_limited":
      throw new HttpError(429, "too_many_test_calls", "Test calls are limited to 3 a day");
    case "not_found":
      throw new HttpError(404, "field_not_found", "Field not found");
    default:
      if (result.reason === TWILIO_UNVERIFIED) {
        throw new HttpError(409, "number_not_verified", "This number is not verified on the demo calling account");
      }
      throw new HttpError(502, "call_failed", "The call could not be placed", { reason: result.reason });
  }
}
