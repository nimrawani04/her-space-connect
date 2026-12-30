import { afterEach, describe, expect, it, vi } from "vitest";
import { scanUrl } from "./link-scan.server";

afterEach(() => vi.unstubAllGlobals());

describe("scanUrl only contacts known link shorteners", () => {
  it.each(["https://example.com/a", "http://169.254.169.254/latest", "http://localhost:8080/", "https://bit.ly.evil.com/x"])(
    "never fetches %s",
    async (url) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      expect((await scanUrl(url)).verdict).not.toBe("safe");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("reads a short link's target without contacting the target", async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 301, headers: { location: "http://169.254.169.254/" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await scanUrl("https://bit.ly/abc");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.finalUrl).toBe("http://169.254.169.254/");
    expect(result.verdict).toBe("unsafe");
  });

  it("stops after a bounded number of hops", async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 301, headers: { location: "https://bit.ly/again" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect((await scanUrl("https://bit.ly/abc")).verdict).toBe("unknown");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
