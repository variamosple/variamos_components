import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionInfoOf, userOf } from "../../test/renderWithContexts";
import { AuthWrapper } from "../Components/AuthWrapper";
import {
  ResponseModel,
  type SessionInfoResponse,
  type SessionUser,
  type singInResponse,
} from "../Model";
import { RouterContext } from "./RouterContext";
import { SessionProvider, useSession } from "./SessionContext";

const ADA = userOf({ id: "ada", name: "Ada Lovelace" });
const GRACE = userOf({ id: "grace", name: "Grace Hopper" });

/** The account of the admin cookie, which another tab may change. */
let cookieAccount: SessionUser | null = ADA;
const sessionInfo = vi.fn(() => sessionInfoOf(cookieAccount)());

const router = {
  navigate: vi.fn(),
  params: {},
  queryParams: new URLSearchParams(),
  pathname: "/",
  basePath: "/app/",
};

/** Lets the answers and the renders that follow them happen. */
const settle = async () => {
  for (let step = 0; step < 5; step++) {
    await act(() => vi.advanceTimersByTimeAsync(0));
  }
};

let isHidden = false;
const showTab = (hidden: boolean) =>
  act(() => {
    isHidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });

const SessionView = () => {
  const session = useSession();
  const [checked, setChecked] = useState<string>("none");
  return (
    <div>
      <p>shown: {session.user?.name ?? "nobody"}</p>
      <p>checked: {checked}</p>
      <button
        type="button"
        onClick={() =>
          void session.checkSession().then((open) => setChecked(String(open)))
        }
      >
        Check
      </button>
      <button
        type="button"
        onClick={() =>
          void Promise.all([
            session.checkSession(),
            session.checkSession(),
            session.checkSession(),
          ]).then((results) => setChecked(results.join(",")))
        }
      >
        Burst check
      </button>
      <button type="button" onClick={() => void session.logout()}>
        Sign out
      </button>
    </div>
  );
};

/** An application that gives a new getSessionInfo at each render. */
const Application = () => {
  const [renders, setRenders] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setRenders(renders + 1)}>
        Render {renders}
      </button>
      <InlineSession />
    </>
  );
};
const InlineSession = () => (
  <SessionProvider
    loginUrl="/login"
    getSessionInfo={() => sessionInfo()}
    requestLogout={() => Promise.resolve(new ResponseModel<void>())}
  >
    <SessionView />
  </SessionProvider>
);

/** A page with a field, which can sign in on itself. */
const Page = () => {
  const session = useSession();
  const [typed, setTyped] = useState("");
  return (
    <>
      <input
        aria-label="Note"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <button
        type="button"
        onClick={() =>
          void session.signIn({ email: "ada@example.test", password: "x" })
        }
      >
        Sign in as Ada
      </button>
    </>
  );
};

const renderSession = (
  children: ReactNode,
  getSessionInfo: () => Promise<
    ResponseModel<SessionInfoResponse>
  > = sessionInfo,
) =>
  render(
    <RouterContext.Provider value={router}>
      <SessionProvider
        loginUrl="/login"
        getSessionInfo={getSessionInfo}
        requestLogout={() => Promise.resolve(new ResponseModel<void>())}
        requestSignIn={() => {
          cookieAccount = ADA;
          return Promise.resolve(new ResponseModel<singInResponse>());
        }}
      >
        {children}
      </SessionProvider>
    </RouterContext.Provider>,
  );

describe("session checks (EV-155, lot 4)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    cookieAccount = ADA;
    sessionInfo.mockClear();
    isHidden = false;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => isHidden,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, "hidden");
  });

  it("asks the session once when the page opens (CMP-06)", async () => {
    renderSession(<SessionView />);
    await settle();
    expect(screen.getByText("shown: Ada Lovelace")).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(sessionInfo).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(sessionInfo).toHaveBeenCalledTimes(2);
  });

  it("asks nothing again when the application gives a new getSessionInfo at each render (CMP-06)", async () => {
    render(
      <RouterContext.Provider value={router}>
        <Application />
      </RouterContext.Provider>,
    );
    await settle();

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Render 0" }));
    await user.click(screen.getByRole("button", { name: "Render 1" }));
    await settle();

    expect(sessionInfo).toHaveBeenCalledOnce();
  });

  it("keeps the page and its state mounted during a sign-in made on it (CMP-06)", async () => {
    cookieAccount = GRACE;
    renderSession(
      <AuthWrapper redirectPath="/login">
        <Page />
      </AuthWrapper>,
    );
    await settle();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.type(screen.getByRole("textbox", { name: "Note" }), "draft");

    await user.click(screen.getByRole("button", { name: "Sign in as Ada" }));
    await settle();

    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("draft");
  });

  it("ignores a check that answers after the sign out (CMP-07)", async () => {
    let answerCheck: (answer: ResponseModel<SessionInfoResponse>) => void =
      () => undefined;
    const getSessionInfo = vi
      .fn<() => Promise<ResponseModel<SessionInfoResponse>>>()
      .mockImplementationOnce(sessionInfoOf(ADA))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerCheck = resolve;
          }),
      )
      .mockImplementation(sessionInfoOf(null));
    renderSession(<SessionView />, getSessionInfo);
    await settle();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    // A service refused a request: the page checks; then the user signs out
    await user.click(screen.getByRole("button", { name: "Check" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByText("shown: nobody")).toBeInTheDocument();

    answerCheck(
      new ResponseModel<SessionInfoResponse>().withData({ user: ADA }),
    );
    await settle();

    expect(screen.getByText("shown: nobody")).toBeInTheDocument();
    expect(screen.getByText("checked: false")).toBeInTheDocument();
  });

  it("says whether the session is open for the account shown (CMP-17)", async () => {
    renderSession(<SessionView />);
    await settle();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Check" }));
    await settle();
    expect(screen.getByText("checked: true")).toBeInTheDocument();

    // Another account signed in in another tab: a request sent again would
    // go with its cookie
    cookieAccount = GRACE;
    await user.click(screen.getByRole("button", { name: "Check" }));
    await settle();
    expect(screen.getByText("checked: false")).toBeInTheDocument();
    expect(screen.getByText("shown: Ada Lovelace")).toBeInTheDocument();
  });

  it("deduplicates concurrent checkSession calls in flight (single-flight)", async () => {
    let answerCheck: (answer: ResponseModel<SessionInfoResponse>) => void =
      () => undefined;
    const getSessionInfo = vi
      .fn<() => Promise<ResponseModel<SessionInfoResponse>>>()
      .mockImplementationOnce(sessionInfoOf(ADA))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerCheck = resolve;
          }),
      );
    renderSession(<SessionView />, getSessionInfo);
    await settle();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Burst check" }));
    expect(getSessionInfo).toHaveBeenCalledTimes(2);

    answerCheck(
      new ResponseModel<SessionInfoResponse>().withData({ user: ADA }),
    );
    await settle();

    expect(screen.getByText("checked: true,true,true")).toBeInTheDocument();
    expect(getSessionInfo).toHaveBeenCalledTimes(2);
  });

  it("checks the session when a signed-out tab is shown again (CMP-17)", async () => {
    cookieAccount = null;
    renderSession(<SessionView />);
    await settle();
    expect(screen.getByText("shown: nobody")).toBeInTheDocument();

    await showTab(true);
    cookieAccount = ADA;
    await showTab(false);
    await settle();

    expect(screen.getByText("shown: Ada Lovelace")).toBeInTheDocument();
  });

  it("renews the token of a hidden tab before it ends (CMP-17)", async () => {
    renderSession(<SessionView />);
    await settle();
    await showTab(true);

    await act(() => vi.advanceTimersByTimeAsync(13 * 60_000));
    expect(sessionInfo).toHaveBeenCalledOnce();
    // A token of 15 minutes: checked a minute before its end
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(sessionInfo).toHaveBeenCalledTimes(2);
  });

  it("checks at once when the tab is shown again after a while", async () => {
    renderSession(<SessionView />);
    await settle();
    await showTab(true);
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(sessionInfo).toHaveBeenCalledOnce();

    await showTab(false);
    await settle();

    expect(sessionInfo).toHaveBeenCalledTimes(2);
  });
});
