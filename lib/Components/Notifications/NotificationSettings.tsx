import type React from "react";
import { useId, useState } from "react";
import { Alert, Button, Card, Form, Spinner } from "react-bootstrap";
import { type PageTexts, pageText } from "../../Common/pageText";
import { useNotifications } from "../../Context/notificationContextValue";
import {
  isEventMuted,
  MUTABLE_EVENT_TYPES,
  toggleMuted,
} from "./mutedEventTypes";

// cspell:disable -- texts in Spanish and French
const SETTINGS_TEXTS = Object.freeze({
  loadFailed: {
    en: "Unable to load notification preferences.",
    es: "No se pudieron cargar las preferencias de notificación.",
    fr: "Impossible de charger les préférences de notification.",
  },
  retry: {
    en: "Retry",
    es: "Reintentar",
    fr: "Réessayer",
  },
} satisfies Record<string, PageTexts>);
// cspell:enable

export const NotificationSettings: React.FC = () => {
  const {
    preferences,
    fetchPreferences,
    updatePreferences,
    isLoading,
    actionError,
    clearActionError,
  } = useNotifications();
  const baseId = useId();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleChannelToggle = (channel: "emailEnabled" | "inAppEnabled") => {
    if (!preferences) return;
    void updatePreferences({ [channel]: !preferences[channel] });
  };

  const handleMutedToggle = (eventType: string) => {
    if (!preferences) return;
    void updatePreferences({
      mutedEventTypes: toggleMuted(preferences.mutedEventTypes, eventType),
    });
  };

  const handleRetry = () => {
    setIsRetrying(true);
    void fetchPreferences().finally(() => setIsRetrying(false));
  };

  if (isLoading && !preferences) {
    return (
      <div className="text-center py-4">
        <Spinner animation="border" size="sm" />
      </div>
    );
  }

  if (!preferences) {
    return (
      <Alert
        variant="warning"
        role="alert"
        className="d-flex justify-content-between align-items-center gap-2"
      >
        <span>{pageText(SETTINGS_TEXTS.loadFailed)}</span>
        <Button
          variant="outline-dark"
          size="sm"
          onClick={handleRetry}
          disabled={isRetrying}
        >
          {isRetrying ? (
            <Spinner animation="border" size="sm" className="me-1" />
          ) : null}
          {pageText(SETTINGS_TEXTS.retry)}
        </Button>
      </Alert>
    );
  }

  return (
    <>
      {actionError ? (
        <Alert
          variant="danger"
          role="alert"
          dismissible
          onClose={clearActionError}
          className="mb-3 py-2 small"
        >
          {actionError}
        </Alert>
      ) : null}
      <Card className="border-0 shadow-sm">
        <Card.Body className="p-3">
          <h6 className="mb-3 text-secondary font-weight-bold">
            Notification Channels
          </h6>
          <Form.Group className="mb-3">
            <Form.Check
              type="switch"
              id={`${baseId}-channel-inapp`}
              label="In-App Notifications (Real-Time)"
              checked={preferences.inAppEnabled}
              onChange={() => handleChannelToggle("inAppEnabled")}
              className="mb-2"
            />
            <Form.Check
              type="switch"
              id={`${baseId}-channel-email`}
              label="Email Alerts"
              checked={preferences.emailEnabled}
              onChange={() => handleChannelToggle("emailEnabled")}
            />
          </Form.Group>

          <hr />

          <h6 className="mb-3 text-secondary font-weight-bold">
            Mute Event Types
          </h6>
          <p className="text-muted small mb-3">
            Check events you do NOT want to receive notifications for.
          </p>
          <Form.Group>
            {MUTABLE_EVENT_TYPES.map((event) => {
              const isMuted = isEventMuted(
                preferences.mutedEventTypes,
                event.key,
              );
              return (
                <Form.Check
                  type="checkbox"
                  key={event.key}
                  id={`${baseId}-mute-${event.key}`}
                  label={event.label}
                  checked={isMuted}
                  onChange={() => handleMutedToggle(event.key)}
                  className="mb-2 text-dark"
                />
              );
            })}
          </Form.Group>
        </Card.Body>
      </Card>
    </>
  );
};
