import { afterEach, expect, test, vi } from "vitest";
import { accountFields, getField, getTonight } from "../lib/api";
import { accessToken } from "../lib/session";

vi.mock("../lib/session", () => ({
  apiBase: "https://example.test",
  accessToken: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("field requests fail closed without a signed-in user", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "0");
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  vi.mocked(accessToken).mockResolvedValue(null);
  await expect(getField("f_demo01")).rejects.toMatchObject({status: 401});
  expect(network).not.toHaveBeenCalled();
});

test("the field list and tonight requests use the access token and never fall back to samples", async () => {
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "0");
  vi.mocked(accessToken).mockResolvedValue("test-access");
  const network = vi.fn()
    .mockResolvedValueOnce(Response.json({fields: [{fieldId: "f_abcd", name: "North", createdAt: "today"}]}))
    .mockResolvedValueOnce(Response.json({status: "pending"}, {status: 404}))
    .mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", network);
  expect(await accountFields()).toEqual([{fieldId: "f_abcd", name: "North", savedAt: "today"}]);
  expect(await getTonight("f_abcd")).toBeNull();
  await expect(getTonight("f_abcd")).rejects.toMatchObject({code: "network_error"});
  for (const [, options] of network.mock.calls) {
    expect(options.headers.Authorization).toBe("Bearer test-access");
    expect(options.cache).toBe("no-store");
  }
});
