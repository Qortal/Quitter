import type { Notification } from '../state/global/notifications';
import { notificationTextParts } from '../utils/notifications';

export function NotificationMessageText({
  notification,
}: {
  notification: Notification;
}) {
  return (
    <>
      {notificationTextParts(notification).map((part, index) =>
        part.bold ? (
          <strong key={`${part.text}-${index}`}>{part.text}</strong>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        )
      )}
    </>
  );
}
