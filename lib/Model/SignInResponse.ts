export interface SignInResponse {
  id?: string;
  redirect: string;
  /**
   * The password is right and the account has a second factor: no session
   * yet, the code is expected (`useSession().verifySecondFactor`).
   */
  mfaRequired?: boolean;
  /** How many days a browser can be trusted, when the admin offers it. */
  trustedDeviceDays?: number;
  /**
   * The secret of a guest account: sent back with its id at the next guest
   * sign in so the admin returns the same guest session.
   */
  guestSecret?: string;
}

/** @deprecated Use `SignInResponse` instead. */
export type singInResponse = SignInResponse;
