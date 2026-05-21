-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('ACTIVE', 'SNOOZED', 'RESOLVED');

-- AlterTable
ALTER TABLE "Notification"
ADD COLUMN "status" "NotificationStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "snoozedUntil" TIMESTAMP(3),
ADD COLUMN "resolvedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Notification_status_dueAt_idx" ON "Notification"("status", "dueAt");

-- CreateIndex
CREATE INDEX "Notification_status_snoozedUntil_idx" ON "Notification"("status", "snoozedUntil");
