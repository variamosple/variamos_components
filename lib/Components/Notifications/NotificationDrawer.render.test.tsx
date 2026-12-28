import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  axeViolations,
  type FakeNotificationServiceOptions,
  fakeNotificationService,
  notificationOf,
  renderWithContexts,
  userOf,
} from "../../../test/renderWithContexts";
import { NOTIFICATION_ACTION_ERRORS } from "../../Context/useNotificationState";
import { NotificationBell } from "./NotificationBell";
import {
  emptyTrashQuestionOf,
  LIVE_UPDATES_PAUSED,
  LOAD_FAILED,
  NotificationDrawer,
  TRASH_RETENTION_NOTE,
} from "./NotificationDrawer";

// The socket of the provider: the tests fire its events
const socketHandlers = new Map<string, (...args: unknown[]) => void>();
vi.mock("socket.io-client", () => ({
  io: () => ({
    // socket.io tries again by itself after a network error
    active: true,
    on: (event: string, handler: (...args: unknown[]) => void) =>
      socketHandlers.set(event, handler),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }),
}));
const fire = (event: string, ...args: unknown[]) =>
  act(() => socketHandlers.get(event)?.(...args));

const SERVICE = "https://notifications.example.test";

/** The bell, whatever count its name says. */
const bell = () => screen.getByRole("button", { name: /^Notifications(,|$)/ });

const openDrawer = async (
  inbox = [
    notificationOf("n-1", "Smart home"),
    notificationOf("n-2", "Robots", true),
  ],
  trash = [notificationOf("n-3", "Old project", true)],
  options: FakeNotificationServiceOptions = {},
) => {
  const service = fakeNotificationService(inbox, trash, options);
  vi.stubGlobal("fetch", service.fetchImpl);
  const user = userOf();
  renderWithContexts(
    <>
      <NotificationBell />
      <NotificationDrawer show onClose={vi.fn()} />
    </>,
    { user, notificationsUrl: SERVICE },
  );
  const drawer = await screen.findByRole("dialog");
  // The inbox is shown once the service answered
  await waitFor(() =>
    expect(service.calls).toContain("GET ?page=1&limit=10&folder=inbox"),
  );
  if (options.listStatus) {
    await within(drawer).findByText(LOAD_FAILED);
  } else if (inbox.length > 0) {
    await within(drawer).findAllByText(/has been created/);
  } else {
    await within(drawer).findByText("Your inbox is empty!");
  }
  return { drawer, calls: service.calls, recover: service.recover };
};

/** n notifications of the inbox, the first `unread` of them unread. */
const inboxOf = (n: number, unread = n) =>
  Array.from({ length: n }, (_, index) =>
    notificationOf(`n-${index + 1}`, `Project ${index + 1}`, index >= unread),
  );

describe("NotificationDrawer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    document.documentElement.lang = "";
  });

  it("lists the inbox and counts the unread notifications on the bell", async () => {
    const { drawer } = await openDrawer();

    expect(
      within(drawer).getByText(
        "The project 'Smart home' has been created successfully.",
      ),
    ).toBeInTheDocument();
    expect(within(drawer).getByText(/'Robots'/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Notifications, 1 unread" }),
    ).toHaveTextContent("1");
  });

  it("marks one, then all notifications as read", async () => {
    const { drawer, calls } = await openDrawer([
      notificationOf("n-1", "Smart home"),
      notificationOf("n-2", "Robots"),
    ]);

    const [first] = within(drawer).getAllByTitle("Mark as read");
    await userEvent.click(first);
    await waitFor(() => expect(calls).toContain("PATCH /n-1/read"));
    expect(within(drawer).getAllByTitle("Mark as read")).toHaveLength(1);

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Mark all as read" }),
    );
    await waitFor(() => expect(calls).toContain("PATCH /read-all"));
    expect(within(drawer).queryByTitle("Mark as read")).not.toBeInTheDocument();
    expect(bell()).toHaveAccessibleName("Notifications");
    expect(bell()).not.toHaveTextContent(/\d/);
  });

  it("moves a notification to the trash", async () => {
    const { drawer, calls } = await openDrawer();

    const [first] = within(drawer).getAllByTitle("Move to trash");
    await userEvent.click(first);

    await waitFor(() => expect(calls).toContain("DELETE /n-1"));
    expect(within(drawer).queryByText(/Smart home/)).not.toBeInTheDocument();
  });

  const openTrash = async (drawer: HTMLElement) => {
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Trash" }),
    );
    await within(drawer).findByText(/Old project/);
  };

  it("shows the trash, says how long it keeps them, and empties it once confirmed", async () => {
    const { drawer, calls } = await openDrawer();

    await openTrash(drawer);
    expect(calls).toContain("GET ?page=1&limit=10&folder=trash");
    expect(within(drawer).getByText(TRASH_RETENTION_NOTE)).toBeInTheDocument();

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Empty Trash" }),
    );
    // The service counts one notification in the trash
    const confirm = await screen.findByRole("dialog", {
      name: "Delete the notification in the trash for good? This cannot be undone.",
    });
    expect(calls).not.toContain("DELETE /trash");
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Empty Trash" }),
    );
    await waitFor(() => expect(calls).toContain("DELETE /trash"));
    expect(
      await within(drawer).findByText("No deleted notifications."),
    ).toBeInTheDocument();
  });

  it("keeps the trash when emptying it is cancelled", async () => {
    const { drawer, calls } = await openDrawer();
    await openTrash(drawer);

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Empty Trash" }),
    );
    const question = emptyTrashQuestionOf(1);
    const confirm = await screen.findByRole("dialog", { name: question });
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Cancel" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: question }),
      ).not.toBeInTheDocument(),
    );
    expect(calls).not.toContain("DELETE /trash");
    expect(within(drawer).getByText(/Old project/)).toBeInTheDocument();
  });

  it("restores a notification from the trash, counted again when unread", async () => {
    const { drawer, calls } = await openDrawer(
      [notificationOf("n-1", "Smart home")],
      [notificationOf("n-3", "Old project")],
    );
    expect(bell()).toHaveTextContent("1");
    await openTrash(drawer);
    expect(
      within(drawer).queryByTitle("Move to trash"),
    ).not.toBeInTheDocument();

    await userEvent.click(within(drawer).getByTitle("Restore to inbox"));

    await waitFor(() => expect(calls).toContain("PATCH /n-3/restore"));
    expect(within(drawer).queryByText(/Old project/)).not.toBeInTheDocument();
    expect(bell()).toHaveAccessibleName("Notifications, 2 unread");
    expect(bell()).toHaveTextContent("2");
  });

  it("offers no restore in the inbox", async () => {
    const { drawer } = await openDrawer();

    expect(
      within(drawer).queryByTitle("Restore to inbox"),
    ).not.toBeInTheDocument();
    expect(
      within(drawer).queryByText(TRASH_RETENTION_NOTE),
    ).not.toBeInTheDocument();
  });

  it("shows a notification received live", async () => {
    const { drawer } = await openDrawer([]);

    fire("notification", notificationOf("n-9", "Live one"));

    expect(await within(drawer).findByText(/'Live one'/)).toBeInTheDocument();
    expect(bell()).toHaveTextContent("1");
  });

  it("keeps a notification received live out of the trash shown (CMP-04)", async () => {
    const { drawer } = await openDrawer();
    await openTrash(drawer);

    fire("notification", notificationOf("n-9", "Live one"));

    await waitFor(() =>
      expect(bell()).toHaveAccessibleName("Notifications, 2 unread"),
    );
    expect(within(drawer).queryByText(/'Live one'/)).not.toBeInTheDocument();
    expect(within(drawer).queryByTitle("Mark as read")).not.toBeInTheDocument();
  });

  it("shows the unread count of the service beyond the first page (CMP-03)", async () => {
    const { drawer, calls } = await openDrawer(inboxOf(35, 25));

    await waitFor(() =>
      expect(bell()).toHaveAccessibleName("Notifications, 25 unread"),
    );
    expect(bell()).toHaveTextContent("25");
    expect(within(drawer).getAllByRole("article")).toHaveLength(10);

    const more = () =>
      within(drawer).getByRole("button", { name: "Load more" });
    await userEvent.click(more());
    await waitFor(() =>
      expect(within(drawer).getAllByRole("article")).toHaveLength(20),
    );
    expect(calls).toContain("GET ?page=2&limit=10&folder=inbox");
    await userEvent.click(more());
    await userEvent.click(
      await within(drawer).findByRole("button", { name: "Load more" }),
    );
    await waitFor(() =>
      expect(within(drawer).getAllByRole("article")).toHaveLength(35),
    );
    // 35 of 35: the service counts no more
    expect(
      within(drawer).queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("counts the first page with a service older than its counts", async () => {
    const { drawer, calls } = await openDrawer(inboxOf(12), [], {
      withoutCounts: true,
    });

    await waitFor(() => expect(calls).toContain("GET /counts"));
    expect(bell()).toHaveAccessibleName("Notifications, 10 unread");
    // A full page may have a next one
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Load more" }),
    );
    await waitFor(() =>
      expect(within(drawer).getAllByRole("article")).toHaveLength(12),
    );
    expect(
      within(drawer).queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("says when the service refuses the list, and loads it again (CMP-04)", async () => {
    const { drawer, recover } = await openDrawer(undefined, undefined, {
      listStatus: 500,
    });

    expect(within(drawer).getByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(
      within(drawer).queryByText("Your inbox is empty!"),
    ).not.toBeInTheDocument();

    recover();
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Retry" }),
    );

    expect(await within(drawer).findByText(/Smart home/)).toBeInTheDocument();
    expect(within(drawer).queryByText(LOAD_FAILED)).not.toBeInTheDocument();
  });

  it("names each card by its title, and its buttons", async () => {
    const { drawer } = await openDrawer();

    const [unread, read] = within(drawer).getAllByRole("article");
    expect(unread).toHaveAccessibleName("Project Created, unread");
    expect(read).toHaveAccessibleName("Project Created");
    expect(
      within(unread as HTMLElement).getByRole("button", {
        name: "Mark as read",
      }),
    ).toBeInTheDocument();
    expect(
      within(read as HTMLElement).getByRole("button", {
        name: "Move to trash",
      }),
    ).toBeInTheDocument();
  });

  it("says when live updates stop, and loads the folder again once back", async () => {
    const { drawer, calls } = await openDrawer();
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Trash" }),
    );
    await within(drawer).findByText(/Old project/);
    fire("connect");

    fire("disconnect", "transport close");
    expect(
      await within(drawer).findByText(LIVE_UPDATES_PAUSED),
    ).toBeInTheDocument();
    fire("connect_error", new Error("xhr poll error"));
    const before = calls.length;
    fire("connect");

    await waitFor(() =>
      expect(
        within(drawer).queryByText(LIVE_UPDATES_PAUSED),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(calls.slice(before)).toContain(
        "GET ?page=1&limit=10&folder=trash",
      ),
    );
  });

  it("says when the inbox is empty", async () => {
    const { drawer } = await openDrawer([], []);

    expect(
      within(drawer).getByText("Your inbox is empty!"),
    ).toBeInTheDocument();
  });

  it("changes the preferences from the settings", async () => {
    const { drawer, calls } = await openDrawer();

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Notification Settings" }),
    );
    const email = await within(drawer).findByRole("checkbox", {
      name: "Email Alerts",
    });
    expect(email).toBeChecked();

    await userEvent.click(email);
    await waitFor(() => expect(email).not.toBeChecked());
    expect(calls).toContain("PATCH /preferences");

    await userEvent.click(within(drawer).getByRole("button", { name: "Back" }));
    expect(
      within(drawer).getByRole("button", { name: "Inbox" }),
    ).toBeInTheDocument();
  });

  it("has no accessibility violation", async () => {
    const { drawer } = await openDrawer();

    expect(drawer).toHaveAccessibleName("Notifications");
    expect(await axeViolations(drawer)).toEqual([]);
  });

  it("shows a dismissible alert when a notification action fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const service = fakeNotificationService(
      [notificationOf("n-1", "Smart home")],
      [],
    );
    const baseFetch = service.fetchImpl;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "PATCH" && String(input).endsWith("/n-1/read")) {
          return Promise.resolve(new Response(null, { status: 500 }));
        }
        return baseFetch(input, init);
      }),
    );
    renderWithContexts(<NotificationDrawer show onClose={vi.fn()} />, {
      user: userOf(),
      notificationsUrl: SERVICE,
    });
    const drawer = await screen.findByRole("dialog");
    await within(drawer).findByText(/Smart home/);

    await userEvent.click(within(drawer).getByTitle("Mark as read"));

    const alert = await within(drawer).findByRole("alert");
    expect(alert).toHaveTextContent(NOTIFICATION_ACTION_ERRORS.markAsRead.en);
    await userEvent.click(
      within(alert).getByRole("button", { name: "Close alert" }),
    );
    expect(within(drawer).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers Retry in NotificationSettings when preferences fail to load and shows save failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let failGetPreferences = true;
    let failPatchPreferences = true;
    const service = fakeNotificationService(
      [notificationOf("n-1", "Smart home")],
      [],
    );
    const baseFetch = service.fetchImpl;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (
          url.endsWith("/preferences") &&
          method === "GET" &&
          failGetPreferences
        ) {
          return Promise.resolve(new Response(null, { status: 500 }));
        }
        if (
          url.endsWith("/preferences") &&
          method === "PATCH" &&
          failPatchPreferences
        ) {
          return Promise.resolve(new Response(null, { status: 500 }));
        }
        return baseFetch(input, init);
      }),
    );
    renderWithContexts(<NotificationDrawer show onClose={vi.fn()} />, {
      user: userOf(),
      notificationsUrl: SERVICE,
    });
    const drawer = await screen.findByRole("dialog");
    await within(drawer).findByText(/Smart home/);

    await userEvent.click(
      within(drawer).getByRole("button", { name: "Notification Settings" }),
    );
    expect(
      await within(drawer).findByText(
        "Unable to load notification preferences.",
      ),
    ).toBeInTheDocument();
    expect(await axeViolations(drawer)).toEqual([]);

    failGetPreferences = false;
    await userEvent.click(
      within(drawer).getByRole("button", { name: "Retry" }),
    );

    const email = await within(drawer).findByRole("checkbox", {
      name: "Email Alerts",
    });
    expect(email).toBeChecked();

    // Failing to update shows an alert without corrupting the toggle
    await userEvent.click(email);
    expect(await within(drawer).findByRole("alert")).toHaveTextContent(
      NOTIFICATION_ACTION_ERRORS.updatePreferences.en,
    );
    expect(email).toBeChecked();

    failPatchPreferences = false;
    await userEvent.click(email);
    await waitFor(() => expect(email).not.toBeChecked());
    expect(within(drawer).queryByRole("alert")).not.toBeInTheDocument();
  });
});
