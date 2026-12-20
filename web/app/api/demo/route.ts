import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

export const runtime = "nodejs";
let pending: Promise<string> | undefined;
let until = 0;

export async function GET() {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  if (!pending || Date.now() >= until) {
    until = Date.now() + 5 * 60_000;
    pending = promisify(execFile)("python", [resolve(process.cwd(), "../infra/scripts/demo_forecast.py")],
      { timeout: 50000, windowsHide: true }).then(({ stdout }) => stdout);
  }
  try {
    const forecast = JSON.parse(await pending);
    return Response.json(forecast, { headers: { "Cache-Control": "no-store" } });
  } catch {
    pending = undefined;
    return Response.json({ error: "forecast_unavailable" }, { status: 503 });
  }
}
