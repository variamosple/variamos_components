import type { MenuItemBase, SessionUser } from "../Model";

/**
 * Whether the user may see a menu entry or open a page: each list that is
 * given and not empty asks one of its values; an empty or absent list asks
 * nothing, as in variamos-security (CMP-10). An entry without roles nor
 * permissions is for everyone, even a visitor without a session.
 */
export function isAllowedFor(
  item: Pick<MenuItemBase, "allowedRoles" | "allowedPermissions">,
  user: Pick<SessionUser, "roles" | "permissions"> | null | undefined,
): boolean {
  const { allowedRoles, allowedPermissions } = item;
  if (!allowedRoles?.length && !allowedPermissions?.length) return true;

  const roles = user?.roles ?? [];
  const permissions = user?.permissions ?? [];
  const hasRole =
    !allowedRoles?.length || allowedRoles.some((role) => roles.includes(role));
  const hasPermission =
    !allowedPermissions?.length ||
    allowedPermissions.some((permission) => permissions.includes(permission));
  return hasRole && hasPermission;
}
