# Migration

What an application changes when it updates the package. The changes of each version are listed in the README.

## 0.15 to 0.16

Nothing is required for an application that uses the package as the README shows. Check these points:

1. **Imports**: the package declares `exports`. Import from `@variamosple/variamos-components`; the paths under `dist/` (`.../dist/Model/ResponseModel.js`, with or without `.js`) still resolve. Any other deep path (`lib/`, `src/`) is refused by Vite, webpack 5 and Node.
2. **Menus and routes**: an empty `allowedRoles` or `allowedPermissions` now asks nothing. An entry with `allowedRoles: []` and permissions was hidden from everyone; it is now shown to the users who have one of the permissions. Look for `allowedRoles: []` in the menus of the application (the admin of VariaMos uses only `allowedPermissions`).
3. **`ProtectedRoute`** calls `navigate(notAuthorizedPath, { replace: true })`. A `navigate` of the `RouterContext` that ignores its options still works; give `replace` to the router of the application (`navigate(path, { replace })` of react-router) so that "Back" skips the refused page. A test that expected `navigate("/403")` expects `navigate("/403", { replace: true })`.
4. **`checkSession()`** resolves to a boolean. A mock of `useSession` in the tests of the application should resolve one (`vi.fn().mockResolvedValue(true)`).
5. **`redirectTo`** of the sign-in page is encoded once (it was encoded twice). A sign-in page that decoded it twice by hand should decode it once; `URLSearchParams` does it.
6. **Bootstrap**: `bootstrap` 5 is an optional peer dependency. An application that loads the CSS from a CDN needs nothing; one that installs `bootstrap` gets a warning from npm if its version is not 5.
7. **`Header` without `NotificationProvider`** no longer throws; an application that added a provider only for the header may remove it if it shows no notification.

## From 0.0.x

An application still on 0.0.x (the PLE, the laboratory and the languages front end use 0.0.23) skips all the versions of the README. The main points: the session is the httpOnly cookie of the admin (0.4.0: requests send `credentials: "include"`, no token in `localStorage`); `getSessionInfo` resolves with the status of the admin as `errorCode` (0.7.0); `requestSignInAsGuest(guestId, guestSecret)` sends both (0.15.0); `NotificationProvider` takes `adminApiUrl` for the notification token (0.15.0). Update to 0.16 in one step, and read the README from 0.2 on.
