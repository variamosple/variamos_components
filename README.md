# @variamosple/variamos-components

React components and contexts shared by the VariaMos front ends: the session, the menu, the header with its user menu and bug report form, the notification bell and drawer, and a few page helpers (paginator, protected route, confirmation modal).

## Install

```bash
npm install @variamosple/variamos-components
```

Peer dependencies: `react` and `react-dom` 18 or 19, `react-bootstrap` 2, `react-bootstrap-icons` 1, and the CSS of Bootstrap 5. `bootstrap` is an optional peer dependency: install it (`bootstrap/dist/css/bootstrap.min.css`), or load the CSS from a CDN.

```tsx
import { Header, SessionProvider } from "@variamosple/variamos-components";
```

Import from the package itself; paths under `dist/` still resolve, for the imports of older versions, but they are not a stable API.

### Providers

`RouterContext.Provider` goes around the application with the router of the application (`navigate`, `params`, `queryParams`, `pathname`, `basePath`), then `SessionProvider`, then `MenuContextProvider`. `NotificationProvider` is optional: inside it, the header shows the notification bell and drawer of a signed-in user; without it, since 0.16.0, the header works without them, and only `useNotifications()` needs it.

```tsx
<RouterContext.Provider value={router}>
  <SessionProvider loginUrl="/login" getSessionInfo={getSessionInfo} requestLogout={requestLogout}>
    <MenuContextProvider requestMenu={requestMenu}>
      <NotificationProvider apiUrl={notificationsUrl} adminApiUrl={adminUrl}>
        <Header signInUrl="/login" adminApiUrl={DEFAULT_ADMIN_API_URL} />
      </NotificationProvider>
    </MenuContextProvider>
  </SessionProvider>
</RouterContext.Provider>
```

The user menu of the header has the class `variamos-header-options`; its id is generated, so tests and styles should use the class.

Since 0.8.0 the header starts with a "Skip to main content" link, hidden until it has the focus, and the logo is a link to the home of the app (`basePath`). The skip link moves the focus to the element whose id is `mainContentId` (`"main-content"` by default, exported as `DEFAULT_MAIN_CONTENT_ID`) instead of jumping to an anchor, which a hash router would read as a route. Give the main content of each page that id and `tabIndex={-1}`, for example `<main id="main-content" tabIndex={-1}>`.

The session lives in the httpOnly `authToken` cookie of the admin service: requests must send it (`credentials: "include"`, or `withCredentials` with axios). Since 0.4.0 the library never keeps the token in `localStorage`, and `SessionProvider` removes the copy that older versions kept there; a front end should not add an `Authorization` header from that storage.

Only the admin ends a session. `SessionProvider` checks `GET /auth/session-info` once a minute and clears the user only when the admin answers 401 or 403. Since 0.7.0, any other failure (no network, a 5xx while the admin restarts, a proxy error page, an error code that is not a number) keeps the user and the open page: `useSession().isServerUnreachable` becomes `true`, the check is tried again after 5 s, 10 s, 20 s, 40 s, then once a minute, and `AuthWrapper` shows a banner instead of sending the user to the sign-in page. `getSessionInfo` should therefore resolve with the status code of the admin as `errorCode` on 401 and 403; whatever it returns otherwise is read as "the admin did not answer".

Since 0.9.0 the bug report form, the notification drawer and `ConfirmationModal` are named by their title (or question) for screen readers, and a page wrapped in `withPageVisit` is recorded even when it is rendered together with `AnalyticsProvider`.

Also since 0.9.0:

- `useQuery` and `usePaginatedQuery` fill `error` (the message of a failed answer, or a generic one when no answer came; `null` after a success), show only the answer of the last request, and change page on a copy of the filter.
- `MenuContextProvider` asks the menu again 2 s, 5 s and 15 s after a failure, instead of keeping an empty menu until the page is reloaded.
- `useSession().logout()` resolves to `false` when the admin could not close the session (other than 401 or 403): the user stays signed in and the header says so. It resolves to `true` once signed out.
- The guest id is read and kept in `localStorage` only when the browser allows it.
- `adminApiUrl` of `Header` has no hidden fallback any more: without it, bug reports go to `/bugs` on the origin of the page (`DEFAULT_ADMIN_API_URL` is `"/v1"`). The library never read `VITE_ADMIN_API_URL` of the application.
- The notification socket falls back to long polling when WebSocket is blocked, and loads the folder shown again after each reconnection; `useNotifications().isOffline` is `true` while the live updates are down, and the drawer says so.
- The drawer asks before emptying the trash, offers to restore each notification of the trash (`useNotifications().restoreNotification`, `PATCH /notifications/:id/restore`), and says that the trash keeps them 30 days. Older versions of `variamos_ms_notifications` without the restore route answer 404 and the notification stays in the trash.

Since 0.9.1 the bug report form names the file chosen and can remove it; a cancelled file dialog no longer keeps, and sends, the file chosen before. The form cannot be closed while it is sending, and it keeps its text and file when the report is refused.

Since 0.10.0 no unsaved input is lost when the connection or the session is lost:

- A form says whether it holds unsaved input with `useUnsavedInput(holdsInput)`. `isUnsavedInput(initial, current)` gives the rule used everywhere: a field differs from the value the form opened with, blanks aside, or a file was chosen. While a form holds input, the browser asks before the tab is closed or reloaded; `hasUnsavedInput()` and `useHasUnsavedInput()` tell the page.
- Past the lifetime of a session token without an answer of the admin (`sessionLifetimeMs` of `SessionProvider`, 15 minutes by default, as `VARIAMOS_JWT_EXP_IN_SECONDS`), the page becomes read only: `useSession().isReadOnly` is `true`, `AuthWrapper` says that the input is kept and sends no form of the page, and the fields stay editable and can be copied. When the admin answers again, the session is renewed and the page goes on.
- When the admin says that the session is over (401, 403) while a form holds input, the page is not left: the user stays shown, `isSessionClosed` and `isReadOnly` are `true`, and `AuthWrapper` offers to sign in again in a new tab (the page goes on once the session is back) or here, after saying that the input would be lost. Once the input is dropped, the page goes to the sign-in page as before. Without input, nothing changes.
- `useSession().checkSession()` checks the session at once: call it when a service answers 401, so that an expired session is renewed, or an ended one said, instead of leaving the page. The bug report form does so after a refusal.
- The texts of the components are in English, Spanish or French, after `<html lang>` (English for any other language).
- Closing a form that holds unsaved input asks first, and only then: `useDiscardConfirmation({ holdsInput, onClose })` gives `requestClose` for every way of closing (close button, Cancel, Escape, a click outside), and `DiscardInputPrompt` asks "Discard your input?" in the form itself, the focus on "Keep editing". The bug report form does so; it now also closes on Escape and outside when it holds nothing, and still not while it is sending.

Since 0.11.0:

- While a dialog is open, the banner of `AuthWrapper` (lost connection, ended session) goes into the dialog on top, first: the dialog keeps the focus inside it and hides the rest of the page from screen readers, so that the banner is reached from the keyboard and announced. It goes back above the page once the dialog is closed.
- A session that ends on a page sends it to the sign-in page with `reason=session-expired` before `redirectTo`, so that the sign-in page says why; a visitor never signed in on the page is sent without it. A 401 of a service should only call `checkSession()`: the admin then renews the session or says it is over.
- `openBugReport({ title, description })` opens the global bug form of the header filled with these texts (the `openReportBugModal` event with this detail; texts only are taken). A filled form left as it is closes at once; what the reporter changes is input as above.
- `DialogErrorBoundary` goes around a dialog that a page opens (`show`, `onClose`): an error thrown while the dialog renders stays in it, which says so, offers to report it with the global bug form (`canReport`, true by default) and closes; the page keeps its own input instead of being replaced by its error page. The global bug form has one: before, an error in it unmounted the whole application and the input of the page.

Since 0.12.0:

- "Logout" in the account menu asks first while a form of the page holds unsaved input (`hasUnsavedInput()`), as leaving the page does: "Keep editing" (focused, also Escape) keeps the page and its input, "Sign out" goes on. Without input it signs out at once, as before. The texts follow `<html lang>` (en, es, fr).
- `useUnsavedInput(holdsInput, { keptOnNavigation: true })` (also an option of `useDiscardConfirmation`) says that a form stays when the page changes, as the global bug form of the header does. `hasUnsavedInput({ leavingPage: true })` leaves such forms out: a guard of the routes of an application uses it, so that the back button no longer asks while only the global bug form holds input. The session and the closing of the tab still count every form.
- `DiscardInputPrompt` takes `discardLabel`, the name of the answer that drops the input ("Discard" by default).

Since 0.13.0 `SessionProvider` handles the second factor of the admin. Give it `requestSignInMfa(code, rememberDevice)`, the call to `POST /auth/sign-in/mfa`. When the password is right and the account has a second factor, `useSession().signIn()` resolves to an answer with `data.mfaRequired` (and `data.trustedDeviceDays` when the admin offers to trust the browser), without an error and without loading a session. `useSession().verifySecondFactor(code, rememberDevice)` then sends the code and loads the session as `signIn` does, so the page goes on without a reload. A refused code resolves with its `errorCode`, and the session is not loaded. A sign-in page that still sets an `errorCode` on the answer that waits for the code works as before.

Since 0.14.0 the bug report form reads its categories from the admin: `GET /bugs/categories`, next to the bug route (`adminApiUrl` without its `/v1`). The route is public and is asked without the cookie, once, when the form first opens: no request is made while the form stays closed. The form opens at once with the fixed list of the library (the categories of the admin when this version was published) and keeps it when the admin answers with an error, an empty or badly formed list, or not within 3 s; it asks again at the next opening. When the list comes while the form is open, the text typed stays, and so does the category chosen while the list holds it; otherwise the form takes the first category of the list, so that it never sends one the admin refuses. Nothing changes for an application that already gives `adminApiUrl`. In local development, an admin whose CORS refuses the origin of the page leaves the fixed list.

Since 0.15.0:

- A guest comes back with a secret, not with its id alone. The admin hands `guestSecret` with the guest (`POST /auth/guest/sign-in`); the library keeps it in `localStorage` next to `guestId`, and `requestSignInAsGuest(guestId, guestSecret)` receives both, null for a new guest: send both in the body. An application that sends only `guestId` gets a new guest at each sign in. A guest kept by an older version has no secret yet: its id is sent alone, and the admin hands it a secret once.
- The session ends on the 401 that session-info of the admin sends for an expired session or a closed account, whose `errorCode` is the text `"UNAUTHORIZED_ACCESS"`: the page goes to the sign-in page, or keeps its unsaved input as for a 401, instead of saying that the server cannot be reached. `"FORBIDDEN"` counts as 403. Nothing changes in the applications: their `getSessionInfo` already gives the body of the admin.
- When a check of the session finds another account than the one shown (a sign-in made in another tab), the page keeps the account it shows and becomes read only: `useSession().isAccountChanged` and `isReadOnly` are `true`, and `AuthWrapper` says that another account is signed in, with a button that reloads the page (the browser asks first when a form holds input). The same account signed in again ends it; a sign-in made on the page itself takes the new account.
- The notification token belongs to one account: it is asked again for the next account, never reused, and an answer asked before the change is dropped; a page left on the previous account has no notifications. Its end is counted on the clock of the browser from the lifetime the token gives (`exp - iat`), renewed a minute before, or a quarter of its lifetime for a short one: a late or early clock no longer matters. A 401 of the notification service renews it and sends the call once more.
- After the notification service refused the socket (token missing or expired), the socket connects again with a new token after 5 s, 10 s, 20 s, 40 s, then once a minute, until a connection lasts: socket.io does not do it by itself after such a refusal.
- `useSession().logout()` forgets the guest kept by the browser once the admin has closed the session: on a shared computer, the next guest gets an account of their own. A sign out that fails keeps it.

Since 0.16.0 (what to change in an application: [MIGRATION.md](MIGRATION.md)):

- Only the answer of the last check of the session is applied; a sign in or a sign out drops the answers asked before. `getSessionInfo` is read at each call, so a new function given by a render is used. The timers of the session, of the sign out and of `AuthWrapper` stop when they unmount.
- `useSession().checkSession()` resolves to `true` when the same account is still signed in, `false` otherwise (it resolved to nothing).
- While the tab is hidden, the session is checked a minute before the token ends (after 14 minutes for 15), and when the tab is shown again. The menu is asked again when the admin answers again after a failure, or when the account changes.
- `AuthWrapper` keeps the page mounted while the session is checked again: a form no longer loses what it holds at each check. `redirectTo` is encoded once, and a redirect is cancelled when the session comes back.
- `isAbsoluteUrl` accepts only `http:` and `https:` addresses, and the redirects of the session (sign-in page, `redirect` of the admin) refuse another protocol (`javascript:`, `data:`) with a warning. The `navigate` of the application receives the menu entries as they are: it refuses the other protocols itself ([MIGRATION.md](MIGRATION.md), point 8).
- `ConfirmationModal` and `DEFAULT_ADMIN_API_URL` are exported by name. `Header` works without a `NotificationProvider`: it shows no bell then.
- Menu entries: an empty list of roles or permissions asks nothing, as `variamos-security` does; before, `allowedRoles: []` next to permissions hid the entry from everyone. `ProtectedRoute` uses the same rule, accepts `allowedRoles`, and goes to `notAuthorizedPath` in place of the refused page in the history, so that "Back" does not open it again. It still does not check the sign in: keep it inside `AuthWrapper`.
- `Paginator` locks "Next" and "Last" without result; `usePaginatedQuery` counts one page when the filter has no page size, and `initialFilter` is optional, as it was never read.
- The bug report says that the attachment is too large on a 413, and that the server refused the report when the answer is not the JSON of the admin.
- `package.json` declares the MIT license, the repository and `exports`: the package itself and the paths under `dist/`. `bootstrap` 5 is an optional peer dependency.

Since 0.17.0 (nothing to change in an application: [MIGRATION.md](MIGRATION.md)):

- The bell shows the unread notifications counted by the service, whatever page the drawer loaded (`GET /notifications/counts`); before, it counted the unread of the first ten only. With an older service, the route answers 404 and the bell counts the first page as before. `useNotifications().counts` gives the three counts of the service (`unread`, `inbox`, `trash`), or `null` until it answers.
- The drawer loads ten notifications at a time, with "Load more" while the folder holds more (`loadMore`, `hasMore`, `isLoadingMore`). The question before emptying the trash says how many notifications it deletes.
- The inbox and the trash have a list each: a notification received live goes to the inbox only, even while the trash is shown, and an answer that comes after a newer request of the same folder is dropped. After a reconnection, the counts and the inbox are loaded again, and the trash when it is shown.
- When the service refuses the list (401, 500) or cannot be reached, the drawer says so with "Retry" instead of an empty inbox: `useNotifications().loadFailed` is `true`.
- The variables of a notification are filled in one pass: a value that holds `{{name}}` is shown as it is; a missing variable, an object or a list shows nothing. A template unknown to this version shows the `title` and `body` of its variables, or "New notification", never its technical key.
- The bell says its unread count to screen readers ("Notifications, 3 unread"); each card is an article named by its title (", unread" when it is), in a list; "Mark as read" and "Move to trash" are named and at least 24 px wide. Menu entries of the same title no longer share a React key.

Since 0.18.0 (nothing to change in an application: [MIGRATION.md](MIGRATION.md)):

- `useSession().logout()` also treats the admin text codes `"UNAUTHORIZED_ACCESS"` and `"FORBIDDEN"` as an already-ended session (clearing the local session and guest storage), and clears local session state synchronously before navigating to the sign-in page instead of waiting on a delayed timer. Discarding unsaved input from the `AuthWrapper` banner clears the local session before redirecting.
- Concurrent `GET /auth/session-info` checks share a single in-flight request, and a sign-in or sign-out invalidates any pending check.
- Sign-in and sign-out events propagate immediately across open tabs over the `"variamos-session"` browser broadcast channel (when supported by the browser), setting `isSessionClosed`, `isAccountChanged`, and `isReadOnly` right away while keeping unsaved input on screen.
- On a 401 from the notification service, the access token cache invalidates only the rejected token so a newer token or an already running refresh is preserved; notification identifiers in REST paths and query parameters are properly URL-encoded.
- `useNotifications()` exposes optional `actionError` and `clearActionError` fields: failures in notification actions (mark as read, delete, restore, empty trash, load or save preferences) surface a localized, dismissible error message (`en`, `es`, `fr`) in `NotificationDrawer` and `NotificationSettings`, and `NotificationSettings` offers a localized "Retry" action when preferences fail to load.
- `useQuery` and `usePaginatedQuery` replace raw technical error strings (such as network or timeout exceptions) with localized user-facing messages while keeping domain error messages from the backend intact.
- `isUnsavedInput` compares Date, Set, and Map values structurally instead of treating every instance as unchanged.

## Development

Requires Node 26 (`.nvmrc`, `.mise.toml`). `npm install` sets up the Git hooks: Biome and cspell on the staged files before a commit, the conventional commit format, and typecheck, lint and tests before a push.

| Command | What it does |
| --- | --- |
| `npm run dev` | Demo page (`src/`), built from the library sources |
| `npm run typecheck` | Types of the library, the demo and the Vite configuration |
| `npm run lint` | Biome (shared configuration of the VariaMos admin module) and the check that no rule is silenced in a comment |
| `npm run format` | Formats the code with Biome |
| `npm run spell` | Spelling (cspell) |
| `npm run find-deadcode` | Unused files, exports and dependencies (knip) |
| `npm test` | Unit and render tests (Vitest, jsdom, Testing Library, axe), with coverage thresholds |
| `npm run build` | Builds `dist/` |
| `npm run check-package` | What `npm pack` would publish, then publint |

The CI runs the same commands on every pull request, and the tests once more with React 18, which the package also accepts (versions locked in `ci/react-18/package-lock.json`). A test checks that every name of this README that looks like an export (`Header`, `useQuery`, `DEFAULT_ADMIN_API_URL`...) is exported by the package.

The package is published to npm by hand, from `main` once the pull request of the version is merged: `npm publish` (it asks for a one-time code), then a tag on the commit published, `git tag vX.Y.Z && git push origin vX.Y.Z`. Every version since 0.2.3 has its tag. The package is under the MIT license (`LICENSE`).

Render tests use `test/renderWithContexts.tsx`: the real session and notification providers over a fake session-info and a fake notification service, and the router and menu given by the test. `axeViolations` lists what axe finds in an element (color contrast aside: jsdom computes no style).
