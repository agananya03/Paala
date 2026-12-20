// Fields set up or opened on this phone, so the farmer never has to keep a field ID.
// Stored only in this browser (localStorage); nothing is sent anywhere.

export interface SavedField {
  fieldId: string;
  name: string;
  savedAt: string;
}

const KEY = "paala.myFields";
const MAX = 10;

export function loadMyFields(): SavedField[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((f) => f && typeof f.fieldId === "string" && typeof f.name === "string") : [];
  } catch {
    return [];
  }
}

function store(list: SavedField[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // storage full or blocked (private mode): the app still works, it just forgets
  }
}

/** Add or refresh a field; the most recently used comes first. */
export function rememberField(fieldId: string, name: string, now = new Date()): SavedField[] {
  const rest = loadMyFields().filter((f) => f.fieldId !== fieldId);
  const list = [{ fieldId, name, savedAt: now.toISOString() }, ...rest];
  store(list);
  return list.slice(0, MAX);
}

export function forgetField(fieldId: string): SavedField[] {
  const list = loadMyFields().filter((f) => f.fieldId !== fieldId);
  store(list);
  return list;
}
