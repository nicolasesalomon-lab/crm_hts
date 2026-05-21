ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "activityId" TEXT;

CREATE INDEX IF NOT EXISTS "Notification_activityId_idx" ON "Notification"("activityId");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Notification_activityId_fkey'
  ) THEN
    ALTER TABLE "Notification"
    ADD CONSTRAINT "Notification_activityId_fkey"
    FOREIGN KEY ("activityId") REFERENCES "Activity"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
