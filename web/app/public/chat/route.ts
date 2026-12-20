import { execFile } from "node:child_process";
import { resolve } from "node:path";

export const runtime = "nodejs";

// Development only. Reuse ChatFn's guide and past replay without calling AWS.
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_API_URL) {
    return new Response(null, { status: 404 });
  }
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  const lang = body?.lang ?? "hi";
  const history = body?.history ?? [];
  if (!Array.isArray(history) || history.length > 6 || history.some(turn =>
    !["user", "assistant"].includes(turn?.role) || typeof turn.text !== "string" ||
    !turn.text.trim() || turn.text.length > 500
  ) || !question || question.length > 500 || !["hi", "en"].includes(lang)) {
    return Response.json({ error: { code: "invalid_request" } }, { status: 400 });
  }
  try {
    const output = await new Promise<string>((accept, reject) => {
      const child = execFile("python", ["-X", "utf8", "-c",
        "import json,sys,chat; print(json.dumps(chat.answer(json.load(sys.stdin), templates_only=True)))"],
        { cwd: resolve(process.cwd(), "../alerts/functions/notify"), timeout: 5000, windowsHide: true },
        (error, stdout) => error ? reject(error) : accept(stdout));
      child.stdin?.on("error", reject);
      child.stdin?.end(JSON.stringify({ question, lang, history, demo: true }));
    });
    return Response.json(JSON.parse(output), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: { code: "chat_unavailable" } }, { status: 503 });
  }
}
