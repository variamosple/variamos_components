import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  renderWithContexts,
  routerOf,
  userOf,
} from "../../../test/renderWithContexts";
import { ResponseModel, type SessionInfoResponse } from "../../Model";
import { ProtectedRoute } from "../ProtectedRoute";
import {
  AuthWrapper,
  SERVER_UNREACHABLE_FIRST_LOAD,
  SERVER_UNREACHABLE_SIGNED_IN,
} from "./index";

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

    // The address is encoded, then encoded again as a parameter
    const redirectTo = encodeURIComponent(
      encodeURIComponent(window.location.href),
    );
    await vi.waitFor(() =>
      expect(router.navigate).toHaveBeenCalledWith(
        `/login?redirectTo=${redirectTo}`,
      ),
    );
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

  it("sends a user without the permission to the refusal page", async () => {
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
      expect(router.navigate).toHaveBeenCalledWith("/403"),
    );
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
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
