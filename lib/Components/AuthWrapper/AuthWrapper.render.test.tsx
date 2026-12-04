import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  renderWithContexts,
  routerOf,
  sessionInfoOf,
  userOf,
} from "../../../test/renderWithContexts";
import { ResponseModel, type SessionInfoResponse } from "../../Model";
import { ProtectedRoute } from "../ProtectedRoute";
import {
  AuthWrapper,
  SERVER_UNREACHABLE_FIRST_LOAD,
  SERVER_UNREACHABLE_SIGNED_IN,
} from "./index";

/** Moves the clock by steps, so that React renders between the timers. */
const advanceBySteps = async (ms: number, step = 1_000) => {
  for (let done = 0; done < ms; done += step) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(step, ms - done)));
  }
};

describe("AuthWrapper", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the page of a signed-in user", async () => {
    renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { user: userOf() },
    );

    expect(await screen.findByText("Private page")).toBeInTheDocument();
  });

  it("sends a signed-out visitor to sign in, with the way back", async () => {
    const router = routerOf();
    renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { router },
    );

    // Encoded once, as a parameter: the sign-in page reads the address
    const redirectTo = new URLSearchParams({
      redirectTo: window.location.href,
    }).toString();
    await vi.waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith(`/login?${redirectTo}`),
    );
    const [[address]] = vi.mocked(router.navigate).mock.calls;
    expect(
      new URLSearchParams(String(address).split("?")[1]).get("redirectTo"),
    ).toBe(window.location.href);
    expect(screen.queryByText("Private page")).not.toBeInTheDocument();
    // Never signed in on this page: no ended session to tell
    expect(router.navigate).not.toHaveBeenCalledWith(
      expect.stringContaining("reason="),
    );
  });

  it("sends to sign in when session-info answers the 401 of a closed account (TRV-79)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const router = routerOf();
    // The body of variamos_ms_admin, as the admin interface reads it
    const closed = Object.assign(new ResponseModel<SessionInfoResponse>(), {
      transactionId: "getSessionInfo",
      errorCode: "UNAUTHORIZED_ACCESS",
      message: "Your session has expired, please log in again.",
    });
    const sessionInfo = vi
      .fn<() => Promise<ResponseModel<SessionInfoResponse>>>()
      .mockResolvedValueOnce(
        new ResponseModel<SessionInfoResponse>().withData({ user: userOf() }),
      )
      .mockResolvedValue(closed);
    renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { router, sessionInfo },
    );
    await screen.findByText("Private page");

    // The next check of the session
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await vi.waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith(
        expect.stringMatching(/^\/login\?reason=session-expired&redirectTo=/),
      ),
    );
    expect(screen.queryByText("Private page")).not.toBeInTheDocument();
    expect(
      screen.queryByText(SERVER_UNREACHABLE_SIGNED_IN),
    ).not.toBeInTheDocument();
  });

  it("does not leave a page that is gone before its sign-in (CMP-07)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const router = routerOf();
    const { unmount } = renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { router },
    );
    await act(() => vi.advanceTimersByTimeAsync(100));

    unmount();
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("sends to sign in again after a session that came back (CMP-07)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let isHidden = false;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => isHidden,
    });
    const showTab = (hidden: boolean) =>
      act(() => {
        isHidden = hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    const router = routerOf();
    const answers = [userOf(), null, userOf(), null];
    let call = 0;
    const sessionInfo = () =>
      sessionInfoOf(answers[Math.min(call++, answers.length - 1)])();
    renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { router, sessionInfo },
    );
    await screen.findByText("Private page");

    // The session ends; the page asks the sign-in, and stays (fake router)
    await advanceBySteps(60_300, 100);
    expect(router.navigate).toHaveBeenCalledTimes(1);
    // Signed in again in another tab, then shown again
    await showTab(true);
    await showTab(false);
    expect(await screen.findByText("Private page")).toBeInTheDocument();

    // The session ends again: the page asks the sign-in again
    await advanceBySteps(60_300, 100);
    expect(router.navigate).toHaveBeenCalledTimes(2);
    Reflect.deleteProperty(document, "hidden");
  });

  it("waits, without sending anywhere, when the admin does not answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const router = routerOf();
    renderWithContexts(
      <AuthWrapper redirectPath="/login">
        <p>Private page</p>
      </AuthWrapper>,
      { router, sessionInfo: () => Promise.reject(new Error("offline")) },
    );

    expect(
      await screen.findByText(SERVER_UNREACHABLE_FIRST_LOAD),
    ).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

describe("ProtectedRoute", () => {
  it("shows the page to a user with one of the permissions", async () => {
    renderWithContexts(
      <ProtectedRoute
        allowedPermissions={["users::query"]}
        notAuthorizedPath="/403"
      >
        <p>Users</p>
      </ProtectedRoute>,
      { user: userOf({ permissions: ["users::query"] }) },
    );

    expect(await screen.findByText("Users")).toBeInTheDocument();
  });

  it("sends a user without the permission to the refusal page, in place of the page (FRS-19)", async () => {
    const router = routerOf();
    renderWithContexts(
      <ProtectedRoute
        allowedPermissions={["users::query"]}
        notAuthorizedPath="/403"
      >
        <p>Users</p>
      </ProtectedRoute>,
      { user: userOf({ permissions: ["projects::query"] }), router },
    );

    await vi.waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith("/403", { replace: true }),
    );
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
  });

  it("asks one of the roles listed, as the menu (CMP-10)", async () => {
    const router = routerOf();
    renderWithContexts(
      <ProtectedRoute
        allowedRoles={["Administrator"]}
        allowedPermissions={[]}
        notAuthorizedPath="/403"
      >
        <p>Roles</p>
      </ProtectedRoute>,
      { user: userOf({ roles: ["Teacher"] }), router },
    );

    await vi.waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith("/403", { replace: true }),
    );
    expect(screen.queryByText("Roles")).not.toBeInTheDocument();
  });

  it("shows nothing and goes nowhere while no one is signed in", async () => {
    const router = routerOf();
    const sessionInfo = vi.fn(sessionInfoOf(null));
    renderWithContexts(
      <ProtectedRoute
        allowedPermissions={["users::query"]}
        notAuthorizedPath="/403"
      >
        <p>Users</p>
      </ProtectedRoute>,
      { router, sessionInfo },
    );

    await vi.waitFor(() => expect(sessionInfo).toHaveBeenCalledWith());
    // The answer of the session is applied
    await act(async () => {});
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("shows a page that asks no permission", async () => {
    renderWithContexts(
      <ProtectedRoute notAuthorizedPath="/403">
        <p>Home</p>
      </ProtectedRoute>,
      { user: userOf() },
    );

    expect(await screen.findByText("Home")).toBeInTheDocument();
  });
});
