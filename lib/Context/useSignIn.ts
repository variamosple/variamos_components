import { useCallback, useRef } from "react";
import type {
  Credentials,
  ResponseModel,
  SessionInfoResponse,
  SignInResponse,
} from "../Model";
import { keepGuest, readGuest } from "./guestId";
import { readSessionAnswer, type SessionAnswer } from "./sessionAnswer";
import { UNAVAILABLE_ANSWER } from "./sessionChecks";

const SIGN_IN_ERROR = "Sign in error.";

type SignInAnswer = Promise<ResponseModel<SignInResponse>>;

export interface SignInRequests {
  getSessionInfo: () => Promise<ResponseModel<SessionInfoResponse>>;
  requestSignIn?: (request: Credentials) => SignInAnswer;
  /**
   * POST /auth/guest/sign-in of the admin, with the guest kept by this
   * browser and its secret: both null for a new guest.
   */
  requestSignInAsGuest?: (
    guestId?: string | null,
    guestSecret?: string | null,
  ) => SignInAnswer;
  requestSignInMfa?: (code: string, rememberDevice: boolean) => SignInAnswer;
}

interface SessionState {
  /** Takes the answer after a sign-in, whatever account it gives. */
  applySignIn: (answer: SessionAnswer) => void;
  setIsLoading: (isLoading: boolean) => void;
}

/** The ways to open a session: password, second factor, guest. */
export function useSignIn(
  requests: SignInRequests,
  { applySignIn, setIsLoading }: SessionState,
) {
  // Keeping the latest request callbacks in a ref lets sign-in handlers keep
  // stable identities even when the caller passes inline arrow functions.
  const requestsRef = useRef(requests);
  requestsRef.current = requests;

  // After a sign in, the session is loaded; its error goes on the answer
  const completeSignIn = useCallback(
    (response: ResponseModel<SignInResponse>) =>
      requestsRef.current
        .getSessionInfo()
        .then((result) => {
          const answer = readSessionAnswer(result);
          applySignIn(answer);
          if (answer.kind !== "signed-in") {
            response.withError(
              result?.errorCode || 500,
              result?.message ?? SIGN_IN_ERROR,
            );
          }
          return response;
        })
        .catch(() => {
          applySignIn(UNAVAILABLE_ANSWER);
          return response.withError(500, SIGN_IN_ERROR);
        }),
    [applySignIn],
  );

  const loading = useCallback(
    (answer: SignInAnswer) => {
      setIsLoading(true);
      return answer.finally(() => setIsLoading(false));
    },
    [setIsLoading],
  );

  const signIn = useCallback(
    (credentials: Credentials) => {
      const { requestSignIn } = requestsRef.current;
      if (!requestSignIn) {
        throw new Error("requestSignIn is not defined.");
      }
      return loading(
        requestSignIn(credentials).then((response) =>
          // The code is still expected: there is no session to load yet
          response?.errorCode || response?.data?.mfaRequired === true
            ? response
            : completeSignIn(response),
        ),
      );
    },
    [loading, completeSignIn],
  );

  const verifySecondFactor = useCallback(
    (code: string, rememberDevice = false) => {
      const { requestSignInMfa } = requestsRef.current;
      if (!requestSignInMfa) {
        throw new Error("requestSignInMfa is not defined.");
      }
      return loading(
        requestSignInMfa(code, rememberDevice).then((response) =>
          response?.errorCode ? response : completeSignIn(response),
        ),
      );
    },
    [loading, completeSignIn],
  );

  const signInAsGuest = useCallback(() => {
    const { requestSignInAsGuest } = requestsRef.current;
    if (!requestSignInAsGuest) {
      throw new Error("requestSignInAsGuest is not defined.");
    }
    // Without its secret, the admin issues a new guest account
    const kept = readGuest();
    return loading(
      requestSignInAsGuest(kept?.id ?? null, kept?.secret ?? null).then(
        (response) => {
          if (response?.errorCode) return response;
          keepGuest(response?.data?.id, response?.data?.guestSecret);
          return completeSignIn(response);
        },
      ),
    );
  }, [loading, completeSignIn]);

  return { signIn, verifySecondFactor, signInAsGuest };
}
