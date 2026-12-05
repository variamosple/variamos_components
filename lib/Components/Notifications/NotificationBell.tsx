import type React from "react";
import { Badge, Button } from "react-bootstrap";
import { Bell } from "react-bootstrap-icons";
import { useNotifications } from "../../Context/NotificationContext";

export interface NotificationBellProps {
  onClick?: () => void;
  className?: string;
}

/**
 * The name of the bell, with the unread count that its badge shows: the
 * name of a button replaces its content for a screen reader (CMP-11).
 */
export const bellLabelOf = (unreadCount: number): string =>
  unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications";

export const NotificationBell: React.FC<NotificationBellProps> = ({
  onClick,
  className = "",
}) => {
  const { unreadCount } = useNotifications();

  return (
    <Button
      variant="link"
      onClick={onClick}
      className={`position-relative p-2 text-light ${className}`}
      aria-label={bellLabelOf(unreadCount)}
      style={{ boxShadow: "none" }}
    >
      <Bell size={22} />
      {unreadCount > 0 ? (
        <Badge
          pill
          bg="danger"
          className="position-absolute translate-middle-y start-50 top-0 border border-white"
          style={{ fontSize: "0.65rem", padding: "0.25em 0.5em" }}
        >
          {unreadCount > 99 ? "99+" : String(unreadCount)}
        </Badge>
      ) : null}
    </Button>
  );
};
