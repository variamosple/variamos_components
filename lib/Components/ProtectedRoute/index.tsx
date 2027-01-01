import type React from "react";
import { type ReactNode, useEffect } from "react";

import { isAllowedFor } from "../../Common/isAllowedFor";
import { useRouter } from "../../Context/RouterContext";
import { useSession } from "../../Context/SessionContext";

export interface ProtectedRouteProps {
  /** One of them is needed; none, or an empty list, asks nothing. */
  allowedPermissions?: string[];
  /** One of them is needed; none, or an empty list, asks nothing. */
  allowedRoles?: string[];
  notAuthorizedPath: string;
  children?: ReactNode;
}

/**
 * Shows its page to a signed-in user who has one of the permissions and one
 * of the roles listed, with the rule of the menu (isAllowedFor);
 * otherwise it goes to `notAuthorizedPath`, in place of the refused page in
 * the history, so that "Back" does not open it again.
 *
 * It does not check the sign in: put it inside an AuthWrapper, which sends a
 * visitor to the sign-in page. Without a session, a page that asks nothing is
 * shown, and a page that asks something shows nothing.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  notAuthorizedPath,
  allowedPermissions,
  allowedRoles,
  children,
}) => {
  const { isAuthenticated, isLoading, user } = useSession();
  const { navigate } = useRouter();
  const isAllowed = isAllowedFor({ allowedPermissions, allowedRoles }, user);

  useEffect(() => {
    if (!isLoading && isAuthenticated && !isAllowed) {
      navigate(notAuthorizedPath, { replace: true });
    }
  }, [isLoading, isAuthenticated, isAllowed, notAuthorizedPath, navigate]);

  if (!isAllowed) return null;

  return <>{children}</>;
};
