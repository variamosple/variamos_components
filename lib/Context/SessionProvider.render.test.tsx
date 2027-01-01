import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionInfoOf, userOf } from "../../test/renderWithContexts";
import { Events } from "../Common/Events";
import { ResponseModel, type SignInResponse } from "../Model";
import { SessionProvider, useSession } from "./SessionContext";

const SessionView = () => {
  const session = useSession();
  const [signedOut, setSignedOut] = useState<boolean>();
  return (
    <div>
      <p>{session.isLoading ? "loading" : "ready"}</p>
      <p>{session.user?.name ?? "nobody"}</p>
      <p>sign out: {String(signedOut)}</p>
      <button
        type="button"
        onClick={() => void session.logout().then(setSignedOut)}
      >
        Sign out
      </button>
      <button
        type="button"
        onClick={() =>
          void session.signIn({ email: "ada@example.test", password: "x" })
        }
      >
        Sign in
      </button>
      <button type="button" onClick={() => void session.signInAsGuest()}>
        Guest
      </button>
    </div>
  );
};

const SessionProbe = ({
  onValue,
}: {
  onValue: (session: ReturnType<typeof useSession>) => void;
}) => {
  const session = useSession();
  onValue(session);
  return <span>{session.user?.name ?? "nobody"}</span>;
};

const signInAnswer = () => Promise.resolve(new ResponseModel<SignInResponse>());

describe("SessionProvider", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("gives the user of the session to the page", async () => {
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(userOf())}
        requestLogout={vi.fn()}
      >
        <SessionView />
      </SessionProvider>,
    );

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ready")).toBeInTheDocument();
  });

  it("signs out, then sends the page to the sign-in address", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const navigation = vi.fn();
    const onNavigate = (event: CustomEvent<string>) => navigation(event.detail);
    Events.subscribe("variamosNavigate", onNavigate);
    const requestLogout = vi.fn(() =>
      Promise.resolve(new ResponseModel<void>()),
    );
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(userOf())}
        requestLogout={requestLogout}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("Ada Lovelace");

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await act(() => vi.advanceTimersByTimeAsync(300));

    expect(requestLogout).toHaveBeenCalledWith();
    expect(navigation).toHaveBeenCalledWith("/login");
    expect(screen.getByText("nobody")).toBeInTheDocument();
    Events.unsubscribe("variamosNavigate", onNavigate);
    vi.useRealTimers();
  });

  it.each([
    [
      "the admin answers an error",
      () => Promise.resolve(new ResponseModel<void>(undefined, 500, "Down")),
    ],
    ["no answer comes", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])(
    "keeps the user signed in when %s on sign out",
    async (_case, requestLogout) => {
      const navigation = vi.fn();
      const onNavigate = (event: CustomEvent<string>) =>
        navigation(event.detail);
      Events.subscribe("variamosNavigate", onNavigate);
      render(
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfoOf(userOf())}
          requestLogout={requestLogout}
        >
          <SessionView />
        </SessionProvider>,
      );
      await screen.findByText("Ada Lovelace");

      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

      expect(await screen.findByText("sign out: false")).toBeInTheDocument();
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
      expect(navigation).not.toHaveBeenCalled();
      Events.unsubscribe("variamosNavigate", onNavigate);
    },
  );

  it.each([401, 403, "UNAUTHORIZED_ACCESS", "FORBIDDEN"])(
    "signs out and forgets the guest when the session was already over (%s)",
    async (errorCode) => {
      localStorage.setItem("guestId", "guest-7");
      localStorage.setItem("guestSecret", "secret-7");
      const closed = Object.assign(new ResponseModel<void>(), {
        errorCode,
        message: "Expired",
      });
      render(
        <SessionProvider
          loginUrl="/login"
          getSessionInfo={sessionInfoOf(userOf())}
          requestLogout={() => Promise.resolve(closed)}
        >
          <SessionView />
        </SessionProvider>,
      );
      await screen.findByText("Ada Lovelace");

      await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

      expect(await screen.findByText("sign out: true")).toBeInTheDocument();
      expect(await screen.findByText("nobody")).toBeInTheDocument();
      expect(localStorage.getItem("guestId")).toBeNull();
      expect(localStorage.getItem("guestSecret")).toBeNull();
    },
  );

  it("clears the session before publishing navigation and does not wipe a fast sign-in", async () => {
    const user = userOf();
    let signedIn = true;
    const events: string[] = [];
    const onNavigate = (event: CustomEvent<string>) => {
      events.push(`navigate:${event.detail}`);
    };
    Events.subscribe("variamosNavigate", onNavigate);
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={() => sessionInfoOf(signedIn ? user : null)()}
        requestLogout={() => {
          signedIn = false;
          return Promise.resolve(new ResponseModel<void>());
        }}
        requestSignIn={() => {
          signedIn = true;
          return signInAnswer();
        }}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("Ada Lovelace");

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("nobody")).toBeInTheDocument();
    expect(events).toEqual(["navigate:/login"]);

    // Signing back in right away stays signed in (no stale delayed timer)
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    Events.unsubscribe("variamosNavigate", onNavigate);
  });

  it("reads the session again after a sign in", async () => {
    const user = userOf();
    let signedIn = false;
    const getSessionInfo = vi.fn(() => sessionInfoOf(signedIn ? user : null)());
    const requestSignIn = vi.fn(() => {
      signedIn = true;
      return signInAnswer();
    });
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={getSessionInfo}
        requestLogout={vi.fn()}
        requestSignIn={requestSignIn}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("nobody");

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText(user.name)).toBeInTheDocument();
    expect(requestSignIn).toHaveBeenCalledWith({
      email: "ada@example.test",
      password: "x",
    });
  });

  it("sends the kept guest and its secret, then keeps the new secret", async () => {
    const guest = userOf({ id: "guest-7", name: "Guest" });
    const requestSignInAsGuest = vi.fn(
      (_id?: string | null, _secret?: string | null) =>
        Promise.resolve(
          new ResponseModel<SignInResponse>().withData({
            id: "guest-7",
            redirect: "",
            guestSecret: "secret-7",
          }),
        ),
    );
    localStorage.setItem("guestId", "guest-7");
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(guest)}
        requestLogout={vi.fn()}
        requestSignInAsGuest={requestSignInAsGuest}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("Guest");

    // A guest kept before the secrets: the admin hands it one, once
    await userEvent.click(screen.getByRole("button", { name: "Guest" }));
    await waitFor(() =>
      expect(requestSignInAsGuest).toHaveBeenCalledWith("guest-7", null),
    );
    await waitFor(() =>
      expect(localStorage.getItem("guestSecret")).toBe("secret-7"),
    );
    expect(localStorage.getItem("guestId")).toBe("guest-7");

    // The next time, the secret goes with the id: the same guest comes back
    await userEvent.click(screen.getByRole("button", { name: "Guest" }));
    await waitFor(() =>
      expect(requestSignInAsGuest).toHaveBeenLastCalledWith(
        "guest-7",
        "secret-7",
      ),
    );
  });

  it("asks a new guest when the browser kept none", async () => {
    const requestSignInAsGuest = vi.fn(() =>
      Promise.resolve(
        new ResponseModel<SignInResponse>().withData({
          id: "guest-8",
          redirect: "",
          guestSecret: "secret-8",
        }),
      ),
    );
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(null)}
        requestLogout={vi.fn()}
        requestSignInAsGuest={requestSignInAsGuest}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("nobody");

    await userEvent.click(screen.getByRole("button", { name: "Guest" }));

    await waitFor(() =>
      expect(requestSignInAsGuest).toHaveBeenCalledWith(null, null),
    );
    await waitFor(() =>
      expect(localStorage.getItem("guestId")).toBe("guest-8"),
    );
    expect(localStorage.getItem("guestSecret")).toBe("secret-8");
  });

  it("keeps the guest when the admin refuses the guest sign in", async () => {
    localStorage.setItem("guestId", "guest-7");
    localStorage.setItem("guestSecret", "secret-7");
    const requestSignInAsGuest = vi.fn(() =>
      Promise.resolve(
        new ResponseModel<SignInResponse>(undefined, 429, "Too many"),
      ),
    );
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(null)}
        requestLogout={vi.fn()}
        requestSignInAsGuest={requestSignInAsGuest}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("nobody");

    await userEvent.click(screen.getByRole("button", { name: "Guest" }));

    await waitFor(() =>
      expect(requestSignInAsGuest).toHaveBeenCalledWith("guest-7", "secret-7"),
    );
    await screen.findByText("ready");
    expect(localStorage.getItem("guestId")).toBe("guest-7");
    expect(localStorage.getItem("guestSecret")).toBe("secret-7");
  });

  it("forgets the guest of the browser on sign out", async () => {
    localStorage.setItem("guestId", "guest-7");
    localStorage.setItem("guestSecret", "secret-7");
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(userOf({ id: "guest-7", name: "Guest" }))}
        requestLogout={() => Promise.resolve(new ResponseModel<void>())}
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("Guest");

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText("sign out: true")).toBeInTheDocument();
    expect(localStorage.getItem("guestId")).toBeNull();
    expect(localStorage.getItem("guestSecret")).toBeNull();
  });

  it("keeps the guest when the sign out fails", async () => {
    localStorage.setItem("guestId", "guest-7");
    localStorage.setItem("guestSecret", "secret-7");
    render(
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={sessionInfoOf(userOf({ id: "guest-7", name: "Guest" }))}
        requestLogout={() =>
          Promise.resolve(new ResponseModel<void>(undefined, 500, "Down"))
        }
      >
        <SessionView />
      </SessionProvider>,
    );
    await screen.findByText("Guest");

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText("sign out: false")).toBeInTheDocument();
    expect(localStorage.getItem("guestId")).toBe("guest-7");
    expect(localStorage.getItem("guestSecret")).toBe("secret-7");
  });

  it("keeps a stable context value reference across parent re-renders", async () => {
    let latest: ReturnType<typeof useSession> | undefined;
    const capture = (session: ReturnType<typeof useSession>) => {
      latest = session;
    };

    const user = userOf({ id: "u-1", name: "Ada" });
    const renderTree = (tick: number) => (
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={() => sessionInfoOf(user)()}
        requestLogout={() => Promise.resolve(new ResponseModel<void>())}
        requestSignIn={() => signInAnswer()}
        requestSignInAsGuest={() => signInAnswer()}
        requestSignInMfa={() => signInAnswer()}
        requestSignUp={() => Promise.resolve(new ResponseModel<unknown>())}
      >
        <div data-tick={tick}>
          <SessionProbe onValue={capture} />
        </div>
      </SessionProvider>
    );

    const { rerender } = render(renderTree(0));
    await screen.findByText("Ada");
    const settled = latest;
    expect(settled).toBeDefined();

    // Parent re-renders with new inline callback props while session state is unchanged
    rerender(renderTree(1));
    const afterRerender = latest;

    expect(Object.is(settled, afterRerender)).toBe(true);
    expect(settled?.signIn).toBe(afterRerender?.signIn);
    expect(settled?.verifySecondFactor).toBe(afterRerender?.verifySecondFactor);
    expect(settled?.signInAsGuest).toBe(afterRerender?.signInAsGuest);
    expect(settled?.signUp).toBe(afterRerender?.signUp);
    expect(settled?.logout).toBe(afterRerender?.logout);
    expect(settled?.checkSession).toBe(afterRerender?.checkSession);
  });
});
