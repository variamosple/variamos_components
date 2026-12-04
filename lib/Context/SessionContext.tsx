import {
  createContext,
  type FC,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react";
import { usePageVisibility } from "../Hooks/usePageVisibility";
import type {
  Credentials,
  ResponseModel,
  SessionInfoResponse,
  SessionUser,
  singInResponse,
  UserRegistration,
} from "../Model";
import { forgetGuest } from "./guestId";
import { forgetStoredSessionToken } from "./storedSessionToken";
import { useSignIn } from "./useSignIn";
import { publishNavigation, useWatchedSession } from "./useWatchedSession";

interface SessionContextType {
  user: SessionUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /**
   * The admin did not answer the last session check (network, restart,
   * proxy error): the user is kept and the check is tried again.
   */
  isServerUnreachable: boolean;
  /**
   * Nothing can be saved: the admin has not answered for longer than a
   * session token lasts, or it said that the session is over while a form
   * holds unsaved input. The page and its input are kept (TRV-65).
   */
  isReadOnly: boolean;
  /**
   * The admin said that the session is over, and the page is kept for the
   * unsaved input of a form: the user stays shown until the input is copied
   * or dropped, or until a new sign-in.
   */
  isSessionClosed: boolean;
  /**
   * Another account was signed in on this browser (in another tab) while
   * the page shows the previous one: the page keeps it, read only, until it
   * is reloaded; the same account signed in again goes on (CMP-02).
   */
  isAccountChanged: boolean;
  /**
   * Checks the session now. Call it when a service refuses a request with
   * 401: an expired session is renewed, an ended one is said. Resolves to
   * true when the session is open for the account shown: the refused
   * request can then be sent again, once (CMP-17).
   */
  checkSession: () => Promise<boolean>;
  /**
   * Signs in with a password. When the account has a second factor, the
   * answer has `data.mfaRequired`, no session is open yet, and the code goes
   * to verifySecondFactor.
   */
  signIn: (credentials: Credentials) => Promise<ResponseModel<singInResponse>>;
  /**
   * Sends the code of the second factor after signIn, then loads the
   * session as signIn does: no reload of the page is needed. With
   * `rememberDevice`, the admin may not ask this browser the code for a while.
   */
  verifySecondFactor: (
    code: string,
    rememberDevice?: boolean,
  ) => Promise<ResponseModel<singInResponse>>;
  signInAsGuest: () => Promise<ResponseModel<singInResponse>>;
  signUp: (
    registration: UserRegistration,
  ) => Promise<ResponseModel<unknown> | null>;
  /**
   * Signs out, and forgets the guest account kept by this browser.
   * Resolves to false when the admin could not close the session: the user
   * stays signed in, the guest is kept, and the page can say so (ADM-N14).
   */
  logout: () => Promise<boolean>;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

const SESSION_OVER_CODES = new Set([401, 403]);

export interface SessionProviderProps {
  loginUrl: string;
  getSessionInfo: () => Promise<ResponseModel<SessionInfoResponse>>;
  requestLogout: () => Promise<ResponseModel<void>>;
  requestSignIn?: (
    request: Credentials,
  ) => Promise<ResponseModel<singInResponse>>;
  /**
   * POST /auth/guest/sign-in of the admin. It receives the guest kept by
   * this browser and the secret the admin handed to it (`guestSecret` of
   * the answer), both null for a new guest, and sends both (EV-146).
   */
  requestSignInAsGuest?: (
    guestId?: string | null,
    guestSecret?: string | null,
  ) => Promise<ResponseModel<singInResponse>>;
  /** POST /auth/sign-in/mfa of the admin, for verifySecondFactor. */
  requestSignInMfa?: (
    code: string,
    rememberDevice: boolean,
  ) => Promise<ResponseModel<singInResponse>>;
  requestSignUp?: (
    request: UserRegistration,
  ) => Promise<ResponseModel<unknown>>;
  /**
   * How long a session token lasts (VARIAMOS_JWT_EXP_IN_SECONDS of the
   * admin), 15 minutes by default: past it without an answer of the admin,
   * the page becomes read only.
   */
  sessionLifetimeMs?: number;
  children: ReactNode;
}

export const SessionProvider: FC<SessionProviderProps> = ({
  loginUrl,
  getSessionInfo,
  requestSignUp,
  requestSignIn,
  requestSignInAsGuest,
  requestSignInMfa,
  requestLogout,
  sessionLifetimeMs,
  children,
}) => {
  const isPageActive = usePageVisibility();
  // isServerUnreachable, isReadOnly, isSessionClosed, isAccountChanged and
  // checkSession go to the page as they are
  const { user, isLoading, setIsLoading, applySignIn, clearSession, ...state } =
    useWatchedSession(getSessionInfo, isPageActive, sessionLifetimeMs);
  const isAuthenticated = user !== null;
  // Cleared with the page: no state is set after it is gone (CMP-07)
  const clearTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(clearTimerRef.current), []);

  // The session lives in the admin cookie: a token kept by an older
  // version is removed
  useEffect(() => {
    forgetStoredSessionToken();
  }, []);

  const { signIn, verifySecondFactor, signInAsGuest } = useSignIn(
    { getSessionInfo, requestSignIn, requestSignInAsGuest, requestSignInMfa },
    { applySignIn, setIsLoading },
  );

  const signUp = (registration: UserRegistration) => {
    if (!requestSignUp) {
      throw new Error("requestSignUp is not defined.");
    }
    setIsLoading(true);
    return requestSignUp(registration).finally(() => setIsLoading(false));
  };

  const logout = () =>
    requestLogout().then(
      (response) => {
        // 401 or 403: the session was already over
        if (
          response?.errorCode &&
          !SESSION_OVER_CODES.has(response.errorCode)
        ) {
          return false;
        }
        forgetStoredSessionToken();
        // The next person on this browser does not get this guest (CMP-16)
        forgetGuest();
        publishNavigation(loginUrl);

        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = setTimeout(clearSession, 200);
        return true;
      },
      () => false,
    );

  return (
    <SessionContext.Provider
      value={{
        user,
        isAuthenticated,
        ...state,
        logout,
        signUp,
        signIn,
        verifySecondFactor,
        signInAsGuest,
        isLoading,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
};

export const useSession = (): SessionContextType => {
  const context = useContext(SessionContext);
  if (context === undefined) {
    throw new Error("useSession must be used within a SessionProvider");
  }
  return context;
};
