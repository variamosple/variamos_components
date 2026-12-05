import { type FC, useId } from "react";
import { Button } from "react-bootstrap";
import {
  ArrowCounterclockwise,
  CircleFill,
  Trash,
} from "react-bootstrap-icons";
import type { NotificationItem } from "../../Context/notificationApi";
import { notificationTextOf } from "./notificationText";

export interface NotificationCardProps {
  item: NotificationItem;
  inInbox: boolean;
  onMarkAsRead: (id: string) => void;
  onDelete: (id: string) => void;
  /** Shown in the trash: takes the notification back to the inbox. */
  onRestore?: (id: string) => void;
}

const formatTime = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });

// A target of 24 px at least (WCAG 2.5.8), whatever the size of the icon
const ICON_STYLE = { boxShadow: "none", minWidth: "24px", minHeight: "24px" };
const ICON_CLASS =
  "p-1 border-0 d-flex align-items-center justify-content-center";

export const NotificationCard: FC<NotificationCardProps> = ({
  item,
  inInbox,
  onMarkAsRead,
  onDelete,
  onRestore,
}) => {
  const { title, body } = notificationTextOf(item);
  const isUnread = inInbox && !item.isRead;
  // The card is an article named by its title (CMP-11)
  const titleId = useId();

  return (
    <article
      aria-labelledby={titleId}
      className={`p-3 mb-2 rounded border shadow-sm ${
        isUnread ? "bg-white border-primary-subtle" : "bg-white border-light"
      }`}
      style={{
        transition: "all 0.2s ease-in-out",
        borderLeft: isUnread ? "4px solid #0d6efd" : "1px solid #dee2e6",
      }}
    >
      <div className="d-flex justify-content-between align-items-start">
        <div className="pe-2 flex-grow-1">
          <h6
            id={titleId}
            className={`mb-1 ${
              isUnread ? "fw-bold text-dark" : "text-secondary fw-semibold"
            }`}
            style={{ fontSize: "0.9rem", lineHeight: "1.25" }}
          >
            {title}
            {isUnread ? (
              <span className="visually-hidden">, unread</span>
            ) : null}
          </h6>
          <p
            className="mb-2 text-muted"
            style={{ fontSize: "0.8rem", color: "#6c757d", lineHeight: "1.3" }}
          >
            {body}
          </p>
          <span className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
            {formatTime(item.createdAt)}
          </span>
        </div>

        <div className="d-flex align-items-center gap-2">
          {isUnread ? (
            <Button
              variant="link"
              className={`${ICON_CLASS} text-primary`}
              onClick={() => onMarkAsRead(item.id)}
              title="Mark as read"
              aria-label="Mark as read"
              style={ICON_STYLE}
            >
              <CircleFill size={8} className="text-primary" />
            </Button>
          ) : null}
          {inInbox ? (
            <Button
              variant="link"
              className={`${ICON_CLASS} text-secondary`}
              onClick={() => onDelete(item.id)}
              title="Move to trash"
              aria-label="Move to trash"
              style={ICON_STYLE}
              onMouseEnter={(e) => {
                const icon = e.currentTarget.querySelector("svg");
                if (icon) icon.style.fill = "#dc3545";
              }}
              onMouseLeave={(e) => {
                const icon = e.currentTarget.querySelector("svg");
                if (icon) icon.style.fill = "currentColor";
              }}
            >
              <Trash size={14} style={{ transition: "fill 0.2s" }} />
            </Button>
          ) : null}
          {!inInbox && onRestore ? (
            <Button
              variant="link"
              className={`${ICON_CLASS} text-secondary`}
              onClick={() => onRestore(item.id)}
              title="Restore to inbox"
              aria-label="Restore to inbox"
              style={ICON_STYLE}
            >
              <ArrowCounterclockwise size={14} />
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
};
