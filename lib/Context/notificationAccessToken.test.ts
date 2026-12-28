import { describe, expect, it, vi } from "vitest";
import {
  accessTokenUrl,
  createAccessTokenProvider,
  lifetimeOf,
} from "./notificationAccessToken";

const okResponse = (token: string, expiresAt: string) =>
  ({
    ok: true,
    json: async () => ({ data: { token, expiresAt } }),
  }) as Response;

const base64url = (value: unknown) =>
  btoa(JSON.stringify(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** A token as the admin signs it: iat and exp on its own clock, in seconds. */
const jwtOf = (iat: number, exp: number, sub = "u-1") =>
  `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url({ sub, iat, exp })}.signature`;

describe("lifetimeOf", () => {
  it("reads exp - iat of the token", () => {
    expect(lifetimeOf(jwtOf(1_000, 1_900))).toBe(900_000);
  });

  it.each([
    ["no payload", "abc"],
    ["a payload that is not JSON", "a.not-json.c"],
    ["no iat", `x.${base64url({ exp: 10 })}.y`],
    ["exp as text", `x.${base64url({ iat: 1, exp: "10" })}.y`],
    ["exp before iat", jwtOf(1_900, 1_000)],
  ])("gives null for %s", (_label, token) => {
    expect(lifetimeOf(token)).toBeNull();
  });
});

describe("accessTokenUrl", () => {
  it.each([
    "https://app.variamos.com/variamos_ms_admin/",
    "https://app.variamos.com/variamos_ms_admin",
    "https://app.variamos.com/variamos_ms_admin/v1",
    "https://app.variamos.com/variamos_ms_admin/v1/",
  ])("builds the token route from %s", (base) => {
    expect(accessTokenUrl(base)).toBe(
      "https://app.variamos.com/variamos_ms_admin/v1/notifications/access-token",
    );
  });
});

describe("createAccessTokenProvider", () => {
  const url = "https://admin.example/v1/notifications/access-token";
  const start = Date.parse("2026-10-17T10:00:00Z");

  it("asks the admin service with its session cookie, never a stored token", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse("tok-1", "2026-10-17T10:15:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    await expect(provider.get()).resolves.toBe("tok-1");
    expect(fetchImpl).toHaveBeenCalledWith(url, { credentials: "include" });
  });

  it("reuses the token until shortly before it expires, then renews it", async () => {
    let clock = start;
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okResponse("tok-1", "2026-10-17T10:15:00Z"))
      .mockResolvedValueOnce(okResponse("tok-2", "2026-10-17T10:30:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => clock,
    });

    await provider.get();
    clock = start + 13 * 60_000;
    await expect(provider.get()).resolves.toBe("tok-1");
    clock = start + 14 * 60_000 + 1;
    await expect(provider.get()).resolves.toBe("tok-2");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("shares one request between concurrent callers", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse("tok-1", "2026-10-17T10:15:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    const tokens = await Promise.all([provider.get(), provider.get()]);

    expect(tokens).toEqual(["tok-1", "tok-1"]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error status", async () => ({ ok: false }) as Response],
    ["a network error", async () => Promise.reject(new Error("offline"))],
    [
      "an unexpected body",
      async () => ({ ok: true, json: async () => ({ data: {} }) }) as Response,
    ],
  ])("returns null for %s", async (_label, respond) => {
    const provider = createAccessTokenProvider({
      url,
      fetchImpl: vi.fn().mockImplementation(respond),
    });

    await expect(provider.get()).resolves.toBeNull();
  });

  it.each([
    ["10 minutes late", -10],
    ["on time", 0],
    ["20 minutes early", 20],
  ])(
    "counts the lifetime of the token on a clock %s (CMP-18)",
    async (_label, offsetMinutes) => {
      // The admin signs at 10:00 for 15 minutes; the browser reads its own
      // clock, off by offsetMinutes
      const serverStart = start / 1000;
      let clock = start + offsetMinutes * 60_000;
      const asked = clock;
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          okResponse(
            jwtOf(serverStart, serverStart + 900),
            "2026-10-17T10:15:00Z",
          ),
        )
        .mockResolvedValueOnce(okResponse("tok-2", "2026-10-17T10:30:00Z"));
      const provider = createAccessTokenProvider({
        url,
        fetchImpl,
        now: () => clock,
      });

      await provider.get();
      clock = asked + 14 * 60_000 - 1;
      await provider.get();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      clock = asked + 14 * 60_000;
      await expect(provider.get()).resolves.toBe("tok-2");
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    },
  );

  it("renews a short token a quarter of its lifetime before its end", async () => {
    let clock = start;
    const iat = start / 1000;
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse(jwtOf(iat, iat + 120), "ignored"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => clock,
    });

    await provider.get();
    clock = start + 90_000 - 1;
    await provider.get();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    clock = start + 90_000;
    await provider.get();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("uses once, without keeping it, a token that looks expired already", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse("tok-1", "2026-10-17T09:00:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    await expect(provider.get()).resolves.toBe("tok-1");
    await provider.get();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("drops the answer of a request made before clear() (CMP-01)", async () => {
    let answer: (response: Response) => void = () => undefined;
    const fetchImpl = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      )
      .mockResolvedValueOnce(okResponse("tok-b", "2026-10-17T10:15:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    const before = provider.get();
    provider.clear();
    const after = provider.get();
    answer(okResponse("tok-a", "2026-10-17T10:15:00Z"));

    await expect(before).resolves.toBeNull();
    await expect(after).resolves.toBe("tok-b");
    await expect(provider.get()).resolves.toBe("tok-b");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("asks again after clear()", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(okResponse("tok-1", "2026-10-17T10:15:00Z"));
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    await provider.get();
    provider.clear();
    await provider.get();

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("invalidate(rejectedToken) preserves an in-flight refresh across concurrent 401s", async () => {
    let resolveRefresh: (response: Response) => void = () => undefined;
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okResponse("tok-old", "2026-10-17T10:15:00Z"))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
    const provider = createAccessTokenProvider({
      url,
      fetchImpl,
      now: () => start,
    });

    expect(await provider.get()).toBe("tok-old");

    // Request 1 gets 401 and starts a single-flight refresh
    provider.invalidate("tok-old");
    const firstRetry = provider.get();
    // Requests 2 and 3 also get 401 with tok-old while the refresh is in flight
    provider.invalidate("tok-old");
    const secondRetry = provider.get();
    provider.invalidate("tok-old");
    const thirdRetry = provider.get();

    resolveRefresh(okResponse("tok-new", "2026-10-17T10:30:00Z"));

    await expect(
      Promise.all([firstRetry, secondRetry, thirdRetry]),
    ).resolves.toEqual(["tok-new", "tok-new", "tok-new"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    // A late 401 carrying the old token does not evict the freshly cached token
    provider.invalidate("tok-old");
    await expect(provider.get()).resolves.toBe("tok-new");
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    // invalidate() without a token drops the current cache
    provider.invalidate();
    fetchImpl.mockResolvedValueOnce(
      okResponse("tok-next", "2026-10-17T10:45:00Z"),
    );
    await expect(provider.get()).resolves.toBe("tok-next");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
