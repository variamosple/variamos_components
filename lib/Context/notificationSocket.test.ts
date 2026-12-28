import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import type { AccessTokenProvider } from "./notificationAccessToken";
import {
  connectNotificationSocket,
  type NotificationSocketClient,
  type NotificationSocketHandlers,
  notificationSocketOptions,
  reconnectDelay,
} from "./notificationSocket";

const providerOf = (token: string | null): AccessTokenProvider => ({
  get: () => Promise.resolve(token),
  invalidate: vi.fn(),
  clear: vi.fn(),
});

const authOf = async (provider: AccessTokenProvider | null) => {
  const callback = vi.fn();
  notificationSocketOptions(provider).auth(callback);
  await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
  return callback.mock.calls[0]?.[0];
};

describe("notificationSocketOptions", () => {
  it("sends the access token, and no user id", async () => {
    const options = notificationSocketOptions(providerOf("t-1"));

    expect(await authOf(providerOf("t-1"))).toEqual({ token: "t-1" });
    expect(options).not.toHaveProperty("query");
    expect(options.transports).toEqual(["websocket", "polling"]);
    expect(options.tryAllTransports).toBe(true);
  });

  it("sends an empty handshake without a token", async () => {
    expect(await authOf(providerOf(null))).toEqual({});
    expect(await authOf(null)).toEqual({});
  });
});

describe("reconnectDelay", () => {
  it("doubles from 5 s, then waits a minute", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(reconnectDelay)).toEqual([
      5_000, 5_000, 10_000, 20_000, 40_000, 60_000, 60_000,
    ]);
  });
});

/** A socket.io client that the test drives. */
class FakeSocket implements NotificationSocketClient {
  active = true;
  readonly connect = vi.fn(() => {
    this.active = true;
  });
  readonly disconnect = vi.fn(() => {
    this.active = false;
  });
  private readonly listeners = new Map<string, (...args: never[]) => void>();

  on(event: string, listener: (...args: never[]) => void) {
    this.listeners.set(event, listener);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    (
      this.listeners.get(event) as ((...values: unknown[]) => void) | undefined
    )?.(...args);
  }
}

describe("connectNotificationSocket (NOT-08)", () => {
  let socket: FakeSocket;
  let provider: AccessTokenProvider;
  let handlers: {
    receive: Mock<NotificationSocketHandlers["receive"]>;
    refresh: Mock<NotificationSocketHandlers["refresh"]>;
    setOffline: Mock<NotificationSocketHandlers["setOffline"]>;
  };
  const connect = () =>
    connectNotificationSocket(
      "https://notifications.test",
      provider,
      handlers,
      () => socket,
    );

  beforeEach(() => {
    vi.useFakeTimers();
    socket = new FakeSocket();
    provider = providerOf("t-1");
    handlers = { receive: vi.fn(), refresh: vi.fn(), setOffline: vi.fn() };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("connects again with a new token after the service refused it", () => {
    connect();
    socket.emit("connect");
    // The service disconnects a socket whose token is expired
    socket.active = false;
    socket.emit("disconnect", "io server disconnect");

    expect(handlers.setOffline).toHaveBeenLastCalledWith(true);
    expect(provider.clear).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(4_999);
    expect(socket.connect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(socket.connect).toHaveBeenCalledOnce();
  });

  it("connects again after a refused handshake, waiting longer each time", () => {
    connect();

    for (const delay of [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]) {
      socket.active = false;
      socket.emit("connect_error", new Error("refused"));
      const before = socket.connect.mock.calls.length;
      vi.advanceTimersByTime(delay - 1);
      expect(socket.connect).toHaveBeenCalledTimes(before);
      vi.advanceTimersByTime(1);
      expect(socket.connect).toHaveBeenCalledTimes(before + 1);
    }
  });

  it("leaves a network error to socket.io, which tries again by itself", () => {
    connect();
    socket.emit("connect_error", new Error("xhr poll error"));
    vi.advanceTimersByTime(120_000);

    expect(handlers.setOffline).toHaveBeenLastCalledWith(true);
    expect(socket.connect).not.toHaveBeenCalled();
    expect(provider.clear).not.toHaveBeenCalled();
  });

  it("starts again from 5 s once a connection has lasted", () => {
    connect();
    for (let refusal = 0; refusal < 3; refusal++) {
      socket.active = false;
      socket.emit("disconnect", "io server disconnect");
      vi.advanceTimersByTime(60_000);
    }
    socket.emit("connect");
    vi.advanceTimersByTime(10_000);
    socket.active = false;
    socket.emit("disconnect", "io server disconnect");
    const before = socket.connect.mock.calls.length;
    vi.advanceTimersByTime(5_000);

    expect(socket.connect).toHaveBeenCalledTimes(before + 1);
  });

  it("does not count a connection the service drops at once as accepted", () => {
    connect();
    socket.active = false;
    socket.emit("disconnect", "io server disconnect");
    vi.advanceTimersByTime(5_000);
    // Connected, then refused by the service right away
    socket.emit("connect");
    socket.active = false;
    socket.emit("disconnect", "io server disconnect");
    const before = socket.connect.mock.calls.length;
    vi.advanceTimersByTime(9_999);
    expect(socket.connect).toHaveBeenCalledTimes(before);
    vi.advanceTimersByTime(1);
    expect(socket.connect).toHaveBeenCalledTimes(before + 1);
  });

  it("loads the list again after a reconnection", () => {
    connect();
    socket.emit("connect");
    socket.emit("disconnect", "transport close");
    socket.emit("connect");

    expect(handlers.refresh).toHaveBeenCalledOnce();
    expect(provider.clear).not.toHaveBeenCalled();
    expect(handlers.setOffline).toHaveBeenLastCalledWith(false);
  });

  it("stops trying once closed", () => {
    const close = connect();
    socket.active = false;
    socket.emit("disconnect", "io server disconnect");

    close();
    vi.advanceTimersByTime(120_000);

    expect(socket.disconnect).toHaveBeenCalledOnce();
    expect(socket.connect).not.toHaveBeenCalled();
  });
});
