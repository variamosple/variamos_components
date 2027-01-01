import type React from "react";
import { useEffect, useId, useState } from "react";
import { Alert, Button, Nav, Offcanvas, Spinner } from "react-bootstrap";
import { ArrowLeft, CheckAll, Gear, Inbox, Trash } from "react-bootstrap-icons";
import type { NotificationItem } from "../../Context/notificationApi";
import { useNotifications } from "../../Context/notificationContextValue";
import ConfirmationModal from "../ConfirmationModal";
import { NotificationCard } from "./NotificationCard";
import { NotificationSettings } from "./NotificationSettings";

export interface NotificationDrawerProps {
  show: boolean;
  onClose: () => void;
}

type Folder = "inbox" | "trash";

/** Shown while the live updates are down. */
export const LIVE_UPDATES_PAUSED =
  "Live updates paused: reconnecting. New notifications will appear once back.";

const isFolder = (key: string | null): key is Folder =>
  key === "inbox" || key === "trash";

interface NotificationListProps {
  folder: Folder;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  loadFailed: boolean;
  notifications: NotificationItem[];
  onMarkAsRead: (id: string) => void;
  onDelete: (id: string) => void;
  onRestore: (id: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

/** Shown when the service refuses the list or cannot be reached. */
export const LOAD_FAILED =
  "Notifications could not be loaded. Check your connection, then try again.";

/** Said when the last load failed, above what was loaded before. */
const LoadFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <Alert
    variant="danger"
    role="alert"
    className="mx-3 mb-3 py-2 small d-flex justify-content-between align-items-center gap-2"
  >
    <span>{LOAD_FAILED}</span>
    <Button variant="outline-danger" size="sm" onClick={onRetry}>
      Retry
    </Button>
  </Alert>
);

/** Said in the trash: TrashPurgeJob of the service deletes them. */
export const TRASH_RETENTION_NOTE =
  "Notifications in the trash are deleted after 30 days.";

const NotificationList: React.FC<NotificationListProps> = ({
  folder,
  isLoading,
  isLoadingMore,
  hasMore,
  loadFailed,
  notifications,
  onMarkAsRead,
  onDelete,
  onRestore,
  onLoadMore,
  onRetry,
}) => {
  const retention =
    folder === "trash" ? (
      <p className="text-muted small text-center mb-3">
        {TRASH_RETENTION_NOTE}
      </p>
    ) : null;
  const failure = loadFailed ? <LoadFailed onRetry={onRetry} /> : null;
  // A folder shown before stays while it is loaded again
  if (isLoading && notifications.length === 0) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }
  if (notifications.length === 0) {
    if (failure) return failure;
    return (
      <div className="text-center py-5 text-muted">
        <p className="mb-0">
          {folder === "inbox"
            ? "Your inbox is empty!"
            : "No deleted notifications."}
        </p>
        {retention}
      </div>
    );
  }
  return (
    <>
      {failure}
      <div className="px-3">
        {retention}
        <ul className="list-unstyled mb-0">
          {notifications.map((item) => (
            <li key={item.id}>
              <NotificationCard
                item={item}
                inInbox={folder === "inbox"}
                onMarkAsRead={onMarkAsRead}
                onDelete={onDelete}
                onRestore={onRestore}
              />
            </li>
          ))}
        </ul>
        {hasMore ? (
          <div className="text-center pb-3">
            <Button
              variant="outline-primary"
              size="sm"
              onClick={onLoadMore}
              disabled={isLoadingMore}
            >
              {isLoadingMore ? (
                <Spinner animation="border" size="sm" className="me-2" />
              ) : null}
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
};

interface FolderActionsProps {
  folder: Folder;
  /** How many notifications the trash holds, when the service said it. */
  trashCount: number | null;
  onMarkAllAsRead: () => void;
  onEmptyTrash: () => void;
}

/** Asked before the trash is emptied: nothing brings it back. */
export const EMPTY_TRASH_QUESTION =
  "Delete every notification in the trash for good? This cannot be undone.";

/**
 * The question before emptying the trash, with the number of notifications
 * deleted: the drawer shows one page of them only.
 */
export function emptyTrashQuestionOf(trashCount: number | null): string {
  if (trashCount === null) return EMPTY_TRASH_QUESTION;
  const what =
    trashCount === 1 ? "the notification" : `the ${trashCount} notifications`;
  return `Delete ${what} in the trash for good? This cannot be undone.`;
}

/** What applies to the whole folder shown. */
const FolderActions: React.FC<FolderActionsProps> = ({
  folder,
  trashCount,
  onMarkAllAsRead,
  onEmptyTrash,
}) => {
  const [isConfirming, setIsConfirming] = useState(false);
  return (
    <div className="d-flex justify-content-end align-items-center p-2 bg-light border-bottom px-3">
      {folder === "inbox" ? (
        <Button
          variant="link"
          size="sm"
          className="p-0 text-primary text-decoration-none d-flex align-items-center"
          onClick={onMarkAllAsRead}
        >
          <CheckAll className="me-1" size={18} />
          Mark all as read
        </Button>
      ) : (
        <Button
          variant="link"
          size="sm"
          className="p-0 text-danger text-decoration-none d-flex align-items-center"
          onClick={() => setIsConfirming(true)}
        >
          <Trash className="me-1" size={16} />
          Empty Trash
        </Button>
      )}
      <ConfirmationModal
        show={isConfirming}
        message={emptyTrashQuestionOf(trashCount)}
        confirmLabel="Empty Trash"
        confirmButtonVariant="danger"
        onCancel={() => setIsConfirming(false)}
        onConfirm={() => {
          setIsConfirming(false);
          onEmptyTrash();
        }}
      />
    </div>
  );
};

interface FolderTabsProps {
  folder: Folder;
  onSelect: (folder: Folder) => void;
}

/** The tabs of the inbox and the trash. */
const FolderTabs: React.FC<FolderTabsProps> = ({ folder, onSelect }) => (
  <Nav
    variant="tabs"
    activeKey={folder}
    onSelect={(key) => {
      if (isFolder(key)) onSelect(key);
    }}
    className="px-3 pt-2 bg-light border-bottom"
  >
    <Nav.Item>
      <Nav.Link eventKey="inbox" className="d-flex align-items-center">
        <Inbox className="me-2" />
        Inbox
      </Nav.Link>
    </Nav.Item>
    <Nav.Item>
      <Nav.Link eventKey="trash" className="d-flex align-items-center">
        <Trash className="me-2" />
        Trash
      </Nav.Link>
    </Nav.Item>
  </Nav>
);

interface DrawerHeaderProps {
  titleId: string;
  showSettings: boolean;
  onToggleSettings: (show: boolean) => void;
}

const DrawerHeader: React.FC<DrawerHeaderProps> = ({
  titleId,
  showSettings,
  onToggleSettings,
}) => (
  <Offcanvas.Header closeButton className="border-bottom">
    <Offcanvas.Title className="d-flex align-items-center w-100">
      {showSettings ? (
        <>
          <Button
            variant="link"
            className="p-0 me-2 text-dark"
            onClick={() => onToggleSettings(false)}
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </Button>
          <span id={titleId}>Settings</span>
        </>
      ) : (
        <div className="d-flex justify-content-between align-items-center w-100 me-3">
          <span id={titleId}>Notifications</span>
          <Button
            variant="link"
            className="p-0 text-secondary"
            onClick={() => onToggleSettings(true)}
            aria-label="Notification Settings"
            style={{ boxShadow: "none" }}
          >
            <Gear size={20} />
          </Button>
        </div>
      )}
    </Offcanvas.Title>
  </Offcanvas.Header>
);

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  show,
  onClose,
}) => {
  const {
    notifications,
    counts,
    isLoading,
    isLoadingMore,
    hasMore,
    loadFailed,
    isOffline,
    actionError,
    clearActionError,
    fetchNotifications,
    loadMore,
    markAsRead,
    markAllAsRead,
    emptyTrash,
    deleteNotification,
    restoreNotification,
  } = useNotifications();

  const [activeFolder, setActiveFolder] = useState<Folder>("inbox");
  const [showSettings, setShowSettings] = useState<boolean>(false);
  // The drawer is announced by its title
  const titleId = useId();

  // Reload notifications whenever the active folder or drawer visibility changes
  useEffect(() => {
    if (show) {
      void fetchNotifications(activeFolder);
    }
  }, [show, activeFolder, fetchNotifications]);

  return (
    <Offcanvas
      show={show}
      onHide={onClose}
      placement="end"
      className="text-dark"
      aria-labelledby={titleId}
    >
      <DrawerHeader
        titleId={titleId}
        showSettings={showSettings}
        onToggleSettings={setShowSettings}
      />

      <Offcanvas.Body className="p-0 d-flex flex-column h-100">
        {showSettings ? (
          <div className="p-3">
            <NotificationSettings />
          </div>
        ) : (
          <>
            <FolderTabs folder={activeFolder} onSelect={setActiveFolder} />

            {isOffline ? (
              <Alert
                variant="warning"
                role="status"
                className="m-3 mb-0 py-2 small"
              >
                {LIVE_UPDATES_PAUSED}
              </Alert>
            ) : null}

            {actionError ? (
              <Alert
                variant="danger"
                role="alert"
                dismissible
                onClose={clearActionError}
                className="m-3 mb-0 py-2 small"
              >
                {actionError}
              </Alert>
            ) : null}

            {notifications.length > 0 ? (
              <FolderActions
                folder={activeFolder}
                trashCount={counts?.trash ?? null}
                onMarkAllAsRead={() => void markAllAsRead()}
                onEmptyTrash={() => void emptyTrash()}
              />
            ) : null}

            {/* Notifications List */}
            <div className="flex-grow-1 overflow-auto bg-light pt-3">
              <NotificationList
                folder={activeFolder}
                isLoading={isLoading}
                isLoadingMore={isLoadingMore}
                hasMore={hasMore}
                loadFailed={loadFailed}
                notifications={notifications}
                onMarkAsRead={(id) => void markAsRead(id)}
                onDelete={(id) => void deleteNotification(id)}
                onRestore={(id) => void restoreNotification(id)}
                onLoadMore={() => void loadMore()}
                onRetry={() => void fetchNotifications(activeFolder)}
              />
            </div>
          </>
        )}
      </Offcanvas.Body>
    </Offcanvas>
  );
};
