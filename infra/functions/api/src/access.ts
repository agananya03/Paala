import type { ApiDependencies } from "./deps.ts";
import { HttpError, demoNoAuth, type ParsedRequest } from "./http.ts";

export async function ownedField(request: ParsedRequest, deps: ApiDependencies, id: string) {
  const field = await deps.fields.getField(id);
  const demo = demoNoAuth();
  if (!field || (!demo && (!request.ownerId || field.ownerId !== request.ownerId))) {
    throw new HttpError(404, "field_not_found", "Field not found");
  }
  return field;
}
