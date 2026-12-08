import type { ChangeAudit } from "@/application/shared/ports";
import type {
  NotificationDraft,
  NotificationItem,
  PushPayload,
} from "@/domain/notifications/notification";

export interface PushSendOptions {
  urgency?: "very-low" | "low" | "normal" | "high";
  ttlSeconds?: number;
}

export interface PushSender {
  sendToUsers(userIds: string[], payload: PushPayload, options?: PushSendOptions): Promise<void>;
  sendToEnabledPassengers(payload: PushPayload, options?: PushSendOptions): Promise<void>;
}

export interface CreateNotificationRecordInput extends NotificationDraft {
  userId: string;
  createdAt: Date;
}

export interface BroadcastNotificationInput extends NotificationDraft {
  createdAt: Date;
}

export interface NotificationRepository {
  isNotificationsEnabled(userId: string): Promise<boolean>;
  create(input: CreateNotificationRecordInput): Promise<NotificationItem>;
  createForEnabledPassengers(input: BroadcastNotificationInput): Promise<number>;
  listByUserId(userId: string, limit?: number): Promise<NotificationItem[]>;
  countUnreadByUserId(userId: string): Promise<number>;
  markAsRead(notificationId: string, userId: string, readAt: Date): Promise<boolean>;
  markAllAsRead(userId: string, readAt: Date): Promise<number>;
  updatePreferences(userId: string, enabled: boolean, audit: ChangeAudit): Promise<boolean>;
}
