import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionInfoOf, userOf } from "../../test/renderWithContexts";
import { AuthWrapper, SESSION_TEXTS } from "../Components/AuthWrapper";
import { useUnsavedInput } from "../Hooks/unsavedInput";
import { ResponseModel, type SessionUser, type singInResponse } from "../Model";
import { NotificationProvider, useNotifications } from "./NotificationContext";
import { RouterContext } from "./RouterContext";
import { SessionProvider, useSession } from "./SessionContext";

// The socket of the notifications: one per account, closed on a change
const sockets: { disconnect: ReturnType<typeof vi.fn> }[] = [];
vi.mock("socket.io-client", () => ({
  io: () => {
    const socket = {
      active: true,
      on: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    sockets.push(socket);
    return socket;
  },
}));

const ADA = userOf({ id: "ada", name: "Ada Lovelace" });
const GRACE = userOf({ id: "grace", name: "Grace Hopper" });

/** The account of the admin cookie, which another tab may change. */
let cookieAccount: SessionUser | null = ADA;
const sessionInfo = vi.fn(() => sessionInfoOf(cookieAccount)());

const nextCheck = () => act(() => vi.advanceTimersByTimeAsync(60_000));

const router = {
  navigate: vi.fn(),
  params: {},
  queryParams: new URLSearchParams(),
  pathname: "/",
  basePath: "/app/",
};

const AccountView = () => {
  const session = useSession();
  return (
    <div>
      <p>shown: {session.user?.name ?? "nobody"}</p>
      <p>read only: {String(session.isReadOnly)}</p>
      <button
        type="button"
        onClick={() =>
          void session.signIn({ email: "grace@example.test", password: "x" })
        }
      >
        Sign in here
      </button>
    </div>
  );
};

const renderPage = (
  requestSignIn?: () => Promise<ResponseModel<singInResponse>>,
) =>
  render(
    <RouterContext.Provider value={router}>
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfo}
        requestLogout={vi.fn()}
        requestSignIn={requestSignIn}
      >
        <AuthWrapper redirectPath="/login">
          <AccountView />
        </AuthWrapper>
      </SessionProvider>
    </RouterContext.Provider>,
  );

const ACCOUNT_CHANGED = SESSION_TEXTS.accountChanged.en;

describe("another account signed in on the browser (CMP-02)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    cookieAccount = ADA;
    router.navigate.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the account shown, read only, and says so", async () => {
    renderPage();
    await screen.findByText("shown: Ada Lovelace");

    cookieAccount = GRACE;
    await nextCheck();

    expect(await screen.findByText(ACCOUNT_CHANGED)).toBeInTheDocument();
    expect(screen.getByText("shown: Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("read only: true")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reload the page" }),
    ).toBeInTheDocument();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("goes on when the same account is signed in again", async () => {
    renderPage();
    await screen.findByText("shown: Ada Lovelace");
    cookieAccount = GRACE;
    await nextCheck();
    await screen.findByText(ACCOUNT_CHANGED);

    cookieAccount = ADA;
    await nextCheck();

    await waitFor(() =>
      expect(screen.queryByText(ACCOUNT_CHANGED)).not.toBeInTheDocument(),
    );
    expect(screen.getByText("read only: false")).toBeInTheDocument();
  });

  it("goes to the sign-in page when the other account signs out", async () => {
    renderPage();
    await screen.findByText("shown: Ada Lovelace");
    cookieAccount = GRACE;
    await nextCheck();
    await screen.findByText(ACCOUNT_CHANGED);

    cookieAccount = null;
    await nextCheck();

    await waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith(
        expect.stringMatching(/^\/login\?reason=session-expired/),
      ),
    );
  });

  it("takes the new account of a sign-in made on the page itself", async () => {
    const requestSignIn = vi.fn(() => {
      cookieAccount = GRACE;
      return Promise.resolve(new ResponseModel<singInResponse>());
    });
    renderPage(requestSignIn);
    await screen.findByText("shown: Ada Lovelace");

    await userEvent.click(screen.getByRole("button", { name: "Sign in here" }));

    expect(await screen.findByText("shown: Grace Hopper")).toBeInTheDocument();
    expect(screen.queryByText(ACCOUNT_CHANGED)).not.toBeInTheDocument();
    expect(screen.getByText("read only: false")).toBeInTheDocument();
  });
});

const TabView = ({
  label,
  holdsInput = false,
}: {
  label: string;
  holdsInput?: boolean;
}) => {
  const session = useSession();
  useUnsavedInput(holdsInput);
  return (
    <div>
      <p>
        {label} shown: {session.user?.name ?? "nobody"}
      </p>
      <p>
        {label} read only: {String(session.isReadOnly)}
      </p>
      <p>
        {label} account changed: {String(session.isAccountChanged)}
      </p>
      <p>
        {label} session closed: {String(session.isSessionClosed)}
      </p>
      <button
        type="button"
        onClick={() =>
          void session.signIn({ email: "other@example.test", password: "x" })
        }
      >
        {label} sign in
      </button>
      <button type="button" onClick={() => void session.logout()}>
        {label} sign out
      </button>
    </div>
  );
};

describe("cross-tab propagation via BroadcastChannel", () => {
  beforeEach(() => {
    cookieAccount = ADA;
    sessionInfo.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("immediately marks another tab read-only when a different account signs in", async () => {
    render(
      <>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => Promise.resolve(new ResponseModel<void>())}
        >
          <TabView label="tab-a" />
        </SessionProvider>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => Promise.resolve(new ResponseModel<void>())}
          requestSignIn={() => {
            cookieAccount = GRACE;
            return Promise.resolve(new ResponseModel<singInResponse>());
          }}
        >
          <TabView label="tab-b" />
        </SessionProvider>
      </>,
    );
    await screen.findByText("tab-a shown: Ada Lovelace");
    await screen.findByText("tab-b shown: Ada Lovelace");

    await userEvent.click(
      screen.getByRole("button", { name: "tab-b sign in" }),
    );

    await waitFor(() =>
      expect(screen.getByText("tab-a read only: true")).toBeInTheDocument(),
    );
    expect(screen.getByText("tab-a account changed: true")).toBeInTheDocument();
    expect(screen.getByText("tab-a shown: Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("tab-b shown: Grace Hopper")).toBeInTheDocument();
  });

  it("propagates sign-out immediately and keeps unsaved input read-only until same account signs back in", async () => {
    let nextAccount: SessionUser = ADA;
    render(
      <>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => Promise.resolve(new ResponseModel<void>())}
        >
          <TabView label="tab-a" holdsInput />
        </SessionProvider>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => {
            cookieAccount = null;
            return Promise.resolve(new ResponseModel<void>());
          }}
          requestSignIn={() => {
            cookieAccount = nextAccount;
            return Promise.resolve(new ResponseModel<singInResponse>());
          }}
        >
          <TabView label="tab-b" />
        </SessionProvider>
      </>,
    );
    await screen.findByText("tab-a shown: Ada Lovelace");
    await screen.findByText("tab-b shown: Ada Lovelace");

    await userEvent.click(
      screen.getByRole("button", { name: "tab-b sign out" }),
    );

    await waitFor(() =>
      expect(
        screen.getByText("tab-a session closed: true"),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("tab-a read only: true")).toBeInTheDocument();
    expect(screen.getByText("tab-a shown: Ada Lovelace")).toBeInTheDocument();

    // Signing back in as Ada in tab B restores tab A immediately
    nextAccount = ADA;
    await userEvent.click(
      screen.getByRole("button", { name: "tab-b sign in" }),
    );

    await waitFor(() =>
      expect(
        screen.getByText("tab-a session closed: false"),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("tab-a read only: false")).toBeInTheDocument();
  });

  it("clears another tab without unsaved input immediately on sign-out", async () => {
    render(
      <>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => Promise.resolve(new ResponseModel<void>())}
        >
          <TabView label="tab-a" />
        </SessionProvider>
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfo}
          requestLogout={() => {
            cookieAccount = null;
            return Promise.resolve(new ResponseModel<void>());
          }}
        >
          <TabView label="tab-b" />
        </SessionProvider>
      </>,
    );
    await screen.findByText("tab-a shown: Ada Lovelace");
    await screen.findByText("tab-b shown: Ada Lovelace");

    await userEvent.click(
      screen.getByRole("button", { name: "tab-b sign out" }),
    );

    await waitFor(() =>
      expect(screen.getByText("tab-a shown: nobody")).toBeInTheDocument(),
    );
  });

  it("works cleanly when BroadcastChannel is unavailable", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfo}
        requestLogout={() => {
          cookieAccount = null;
          return Promise.resolve(new ResponseModel<void>());
        }}
      >
        <TabView label="solo" />
      </SessionProvider>,
    );

    expect(
      await screen.findByText("solo shown: Ada Lovelace"),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "solo sign out" }),
    );
    expect(await screen.findByText("solo shown: nobody")).toBeInTheDocument();
  });
});

/** A page that loads the inbox, and signs in on the page itself. */
const Inbox = () => {
  const { fetchNotifications } = useNotifications();
  const { signIn } = useSession();
  return (
    <>
      <button type="button" onClick={() => void fetchNotifications()}>
        Load
      </button>
      <button
        type="button"
        onClick={() =>
          void signIn({ email: "grace@example.test", password: "x" })
        }
      >
        Sign in here
      </button>
    </>
  );
};

describe("the notification token follows the account (CMP-01)", () => {
  const ADMIN = "https://admin.example.test/";
  const SERVICE = "https://notifications.example.test";
  // What the service received: the bearer of each call
  let bearers: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    cookieAccount = ADA;
    bearers = [];
    sockets.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string, init?: RequestInit) => {
        if (input.endsWith("/v1/notifications/access-token")) {
          // The admin issues the token of the account of its cookie
          return Promise.resolve(
            Response.json({
              data: {
                token: `token-of-${cookieAccount?.id}`,
                expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
              },
            }),
          );
        }
        bearers.push(new Headers(init?.headers).get("Authorization") ?? "none");
        return Promise.resolve(Response.json([]));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const renderWithNotifications = () =>
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfo}
        requestLogout={vi.fn()}
        requestSignIn={() => {
          cookieAccount = GRACE;
          return Promise.resolve(new ResponseModel<singInResponse>());
        }}
      >
        <NotificationProvider apiUrl={SERVICE} adminApiUrl={ADMIN}>
          <Inbox />
        </NotificationProvider>
      </SessionProvider>,
    );

  it("asks a token for the new account after a sign-in on the page", async () => {
    renderWithNotifications();
    await waitFor(() => expect(bearers).toContain("Bearer token-of-ada"));

    await userEvent.click(screen.getByRole("button", { name: "Sign in here" }));
    await waitFor(() => expect(bearers).toContain("Bearer token-of-grace"));
    const afterSignIn = bearers.length;
    await userEvent.click(screen.getByRole("button", { name: "Load" }));

    // The list and its counts: each with the token of the new account
    await waitFor(() =>
      expect(bearers.slice(afterSignIn)).toEqual([
        "Bearer token-of-grace",
        "Bearer token-of-grace",
      ]),
    );
    expect(sockets[0]?.disconnect).toHaveBeenCalledWith();
  });

  it("closes the notifications of a page left on the previous account", async () => {
    renderWithNotifications();
    await waitFor(() => expect(bearers).toContain("Bearer token-of-ada"));

    // Grace signs in in another tab
    cookieAccount = GRACE;
    await nextCheck();

    await waitFor(() => expect(sockets[0]?.disconnect).toHaveBeenCalledWith());
    const before = bearers.length;
    await userEvent.click(screen.getByRole("button", { name: "Load" }));
    expect(bearers.length).toBe(before);
    expect(bearers).not.toContain("Bearer token-of-grace");
  });
});
