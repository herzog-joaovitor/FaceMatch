import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, listPersons, recognize } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("builds query strings", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ items: [], total: 0, limit: 5, offset: 10 }));
    vi.stubGlobal("fetch", fetch);

    await listPersons({ q: "silva", limit: 5, offset: 10 });

    expect(fetch.mock.calls[0][0]).toBe("/api/persons?q=silva&limit=5&offset=10");
  });

  it("surfaces the API's error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ detail: "Too many photos" }, { status: 429 })),
    );

    const error = await recognize(new Blob(["x"])).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: "Too many photos", status: 429 });
  });

  it("explains when the service can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(listPersons({})).rejects.toThrow(/Couldn't reach the recognition service/);
  });
});
