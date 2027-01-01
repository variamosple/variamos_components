import { type ComponentType, createContext, useContext } from "react";

export type NotificationHeaderSlotComponent = ComponentType<{
  className?: string;
}>;

/**
 * Internal dependency-inversion slot populated by NotificationProvider so
 * Header renders the bell and drawer when notifications are mounted without
 * statically coupling ./layout to ./notifications or socket.io-client.
 */
export const NotificationHeaderSlotContext =
  createContext<NotificationHeaderSlotComponent | null>(null);

export const useNotificationHeaderSlot = () =>
  useContext(NotificationHeaderSlotContext);
