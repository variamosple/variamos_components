import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fakeNotificationService,
  notificationOf,
  renderWithContexts,
  userOf,
} from "../../../test/renderWithContexts";
import { MenuItemComponent } from "../Header/MenuItem";
import { NotificationBell } from "./NotificationBell";

/** The query MIGRATION.md gives (0.16 to 0.17): the bell alone. */
const BELL_LABEL = /^Notifications(, \d+ unread)?$/;
const findBell = () =>
  screen.getByLabelText(BELL_LABEL, { selector: "button" });

/**
 * The bell next to what an application shows with the same name: a menu
 * entry of the header (a button, as in the admin of VariaMos) and a link.
 */
const renderNextToMenu = async (
  inbox = [notificationOf("n-1", "Robots", true)],
) => {
  const service = fakeNotificationService(inbox, []);
  vi.stubGlobal("fetch", service.fetchImpl);
  renderWithContexts(
    <>
      <MenuItemComponent
        title="Notifications"
        type="location"
        location="/notifications"
      />
      <a href="/notifications">Notifications</a>
      <NotificationBell />
    </>,
    { user: userOf(), notificationsUrl: "https://notifications.example.test" },
  );
  await waitFor(() => expect(service.calls).toContain("GET /counts"));
};

describe("finding the bell in an application (I9)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is not done by its name: a menu entry has the same one", async () => {
    await renderNextToMenu();

    expect(
      screen.getAllByRole("button", { name: /^Notifications/ }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("button", { name: "Notifications" }),
    ).toHaveLength(2);
  });

  it("finds the bell alone by its label while nothing is unread", async () => {
    await renderNextToMenu();

    expect(findBell()).toHaveAttribute("aria-label", "Notifications");
    expect(findBell()).not.toHaveTextContent(/\S/);
  });

  it("finds the bell alone by its label with unread notifications", async () => {
    await renderNextToMenu([
      notificationOf("n-1", "Smart home"),
      notificationOf("n-2", "Robots"),
      notificationOf("n-3", "Drones"),
    ]);

    await waitFor(() =>
      expect(findBell()).toHaveAccessibleName("Notifications, 3 unread"),
    );
    expect(findBell()).toHaveTextContent("3");
  });
});
