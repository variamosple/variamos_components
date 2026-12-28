import { describe, expect, it, vi } from "vitest";
import example from "./notification-realtime.example.json" with {
  type: "json",
};
import { createAccessTokenProvider } from "./notificationAccessToken";
import {
  countsOf,
  createNotificationApi,
  notificationItemOf,
  preferencesOf,
} from "./notificationApi";

const item = {
  id: "n-1",
  templateKey: "project_created",
  variables: { projectName: "Demo" },
  metadata: {},
  isRead: false,
  createdAt: "2026-11-14T10:00:00.000Z",
};

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const apiWith = (fetchImpl: typeof fetch) =>
  createNotificationApi({
    apiUrl: "https://notifications.test",
    getHeaders: () => Promise.resolve({ Authorization: "Bearer t" }),
    fetchImpl,
  });

describe("notificationItemOf", () => {
  it("keeps the fields the drawer shows", () => {
    expect(notificationItemOf(item)).toEqual({
      id: "n-1",
      templateKey: "project_created",
      variables: { projectName: "Demo" },
      metadata: {},
      isRead: false,
      createdAt: "2026-11-14T10:00:00.000Z",
    });
  });

  // CA-NT-18: the same example is kept in variamos_ms_notifications
  // (src/Infrastructure/WebSockets/notification-realtime.example.json), whose
  // test checks that the service emits it. Change both copies together.
  it("reads the real-time message of the service example without a loss", () => {
    expect(notificationItemOf(example)).toEqual(example);
  });

  it("gives empty variables when the service sends none", () => {
    expect(notificationItemOf({ ...item, variables: null })?.variables).toEqual(
      {},
    );
  });

  it.each([
    ["no id", { ...item, id: undefined }],
    ["a number as read flag", { ...item, isRead: 0 }],
    ["not an object", "n-1"],
  ])("refuses a notification with %s", (_label, value) => {
    expect(notificationItemOf(value)).toBeNull();
  });
});

describe("preferencesOf", () => {
  it("keeps only the muted types written as text", () => {
    expect(
      preferencesOf({
        userId: "u-1",
        emailEnabled: true,
        inAppEnabled: false,
        mutedEventTypes: ["a", 3],
      }),
    ).toEqual({
      emailEnabled: true,
      inAppEnabled: false,
      mutedEventTypes: ["a"],
    });
  });

  it("refuses preferences without the flags", () => {
    expect(preferencesOf({ mutedEventTypes: [] })).toBeNull();
  });
});

describe("createNotificationApi", () => {
  it("lists a folder page with the headers given", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => json([item, { id: 2 }]));

    const items = await apiWith(fetchImpl).list({
      folder: "trash",
      page: 2,
      limit: 10,
    });

    expect(items?.map(({ id }) => id)).toEqual(["n-1"]);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://notifications.test/notifications?page=2&limit=10&folder=trash",
    );
    expect(init?.headers).toEqual({ Authorization: "Bearer t" });
  });

  it("gives null when the service refuses the list", async () => {
    const api = apiWith(vi.fn<typeof fetch>(() => json({}, 401)));
    await expect(
      api.list({ folder: "inbox", page: 1, limit: 10 }),
    ).resolves.toBeNull();
  });

  it.each([
    ["markAsRead", "/notifications/n-1/read", "PATCH"],
    ["remove", "/notifications/n-1", "DELETE"],
    ["restore", "/notifications/n-1/restore", "PATCH"],
  ] as const)("%s calls %s with %s", async (action, path, method) => {
    const fetchImpl = vi.fn<typeof fetch>(() => json({}));

    await expect(apiWith(fetchImpl)[action]("n-1")).resolves.toBe(true);

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`https://notifications.test${path}`);
    expect(init?.method).toBe(method);
  });

  it("encodes notification identifiers in path segments", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => json({}));
    const api = apiWith(fetchImpl);
    const unsafeId = "../read-all?foo=1#bar";
    const encoded = encodeURIComponent(unsafeId);

    await api.markAsRead(unsafeId);
    await api.remove(unsafeId);
    await api.restore(unsafeId);

    const urls = fetchImpl.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      `https://notifications.test/notifications/${encoded}/read`,
      `https://notifications.test/notifications/${encoded}`,
      `https://notifications.test/notifications/${encoded}/restore`,
    ]);
  });

  it.each([
    ["markAllAsRead", "/notifications/read-all", "PATCH"],
    ["emptyTrash", "/notifications/trash", "DELETE"],
  ] as const)("%s calls %s with %s", async (action, path, method) => {
    const fetchImpl = vi.fn<typeof fetch>(() => json({}, 500));

    await expect(apiWith(fetchImpl)[action]()).resolves.toBe(false);

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`https://notifications.test${path}`);
    expect(init?.method).toBe(method);
  });

  it("sends the preference changes as JSON", async () => {
    const saved = {
      emailEnabled: false,
      inAppEnabled: true,
      mutedEventTypes: [],
    };
    const fetchImpl = vi.fn<typeof fetch>(() => json(saved));

    await expect(
      apiWith(fetchImpl).updatePreferences({ emailEnabled: false }),
    ).resolves.toEqual(saved);
    expect(fetchImpl.mock.calls[0]?.[1]?.body).toBe('{"emailEnabled":false}');
  });

  it("names the recipient in no address: the service reads the token", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => json({}));
    const api = apiWith(fetchImpl);

    await api.list({ folder: "inbox", page: 1, limit: 10 });
    await api.markAsRead("n-1");
    await api.markAllAsRead();
    await api.emptyTrash();
    await api.remove("n-1");
    await api.preferences();
    await api.updatePreferences({ emailEnabled: false });

    const urls = fetchImpl.mock.calls.map(([url]) => String(url));
    expect(urls).toHaveLength(7);
    expect(urls).toContain(
      "https://notifications.test/notifications/preferences",
    );
    for (const url of urls) expect(url).not.toMatch(/recipientId|userId/);
  });
});

describe("a refused access token (CMP-18)", () => {
  const apiRenewing = (fetchImpl: typeof fetch) => {
    let token = 1;
    const onUnauthorized = vi.fn(() => {
      token += 1;
    });
    const api = createNotificationApi({
      apiUrl: "https://notifications.test",
      getHeaders: () => Promise.resolve({ Authorization: `Bearer t-${token}` }),
      onUnauthorized,
      fetchImpl,
    });
    return { api, onUnauthorized };
  };
  const tokenOf = (call: unknown[]) =>
    new Headers((call[1] as RequestInit).headers).get("Authorization");

  it("is renewed, and the call sent once more with the new one", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(json({ message: "Unauthorized" }, 401))
      .mockReturnValueOnce(json([item]));
    const { api, onUnauthorized } = apiRenewing(fetchImpl);

    const items = await api.list({ folder: "inbox", page: 1, limit: 10 });

    expect(items?.map((n) => n.id)).toEqual(["n-1"]);
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls.map(tokenOf)).toEqual([
      "Bearer t-1",
      "Bearer t-2",
    ]);
  });

  it("is tried again once only", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(() => json({ message: "Unauthorized" }, 401));
    const { api, onUnauthorized } = apiRenewing(fetchImpl);

    await expect(api.markAllAsRead()).resolves.toBe(false);
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([403, 404, 500])("is kept on %i", async (status) => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(() => json({}, status));
    const { api, onUnauthorized } = apiRenewing(fetchImpl);

    await expect(api.markAsRead("n-1")).resolves.toBe(false);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("renews once across concurrent 401 responses without cancelling in-flight refresh", async () => {
    const start = Date.parse("2026-10-17T10:00:00Z");
    const tokenFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: { token: "t-old", expiresAt: "2026-10-17T10:15:00Z" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: { token: "t-new", expiresAt: "2026-10-17T10:30:00Z" },
        }),
      );
    const provider = createAccessTokenProvider({
      url: "https://admin.test/v1/notifications/access-token",
      fetchImpl: tokenFetch,
      now: () => start,
    });
    const serviceFetch = vi.fn<typeof fetch>((input, init) => {
      const auth = new Headers(init?.headers).get("Authorization");
      if (auth !== "Bearer t-new") return json({ message: "Expired" }, 401);
      const url = String(input);
      if (url.endsWith("/counts")) {
        return json({ unread: 1, inbox: 1, trash: 0 });
      }
      if (url.endsWith("/preferences")) {
        return json({
          emailEnabled: true,
          inAppEnabled: true,
          mutedEventTypes: [],
        });
      }
      return json([item]);
    });
    const api = createNotificationApi({
      apiUrl: "https://notifications.test",
      getHeaders: async (): Promise<Record<string, string>> => {
        const token = await provider.get();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
      onUnauthorized: (rejectedToken) => provider.invalidate(rejectedToken),
      fetchImpl: serviceFetch,
    });

    const [list, counts, preferences] = await Promise.all([
      api.list({ folder: "inbox", page: 1, limit: 10 }),
      api.counts(),
      api.preferences(),
    ]);

    expect(list?.map((n) => n.id)).toEqual(["n-1"]);
    expect(counts).toEqual({ unread: 1, inbox: 1, trash: 0 });
    expect(preferences?.emailEnabled).toBe(true);
    // Initial fetch + single shared refresh
    expect(tokenFetch).toHaveBeenCalledTimes(2);
  });
});

describe("counts (CMP-03)", () => {
  it("reads the counts of the service", async () => {
    const fetchImpl = vi.fn(() => json({ unread: 25, inbox: 35, trash: 4 }));

    await expect(apiWith(fetchImpl).counts()).resolves.toEqual({
      unread: 25,
      inbox: 35,
      trash: 4,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://notifications.test/notifications/counts",
      expect.anything(),
    );
  });

  it("gives null for a service older than the route (404)", async () => {
    await expect(
      apiWith(() => json({ message: "Not Found" }, 404)).counts(),
    ).resolves.toBeNull();
  });

  it.each([
    ["a missing count", { unread: 1, inbox: 2 }],
    ["a count as text", { unread: "1", inbox: 2, trash: 0 }],
    ["a negative count", { unread: -1, inbox: 2, trash: 0 }],
    ["a fraction", { unread: 1.5, inbox: 2, trash: 0 }],
  ])("refuses counts with %s", (_label, body) => {
    expect(countsOf(body)).toBeNull();
  });
});
