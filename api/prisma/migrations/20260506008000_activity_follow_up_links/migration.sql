ALTER TABLE "Activity"
  ADD COLUMN "parentActivityId" TEXT;

CREATE INDEX "Activity_parentActivityId_idx" ON "Activity"("parentActivityId");

ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_parentActivityId_fkey"
  FOREIGN KEY ("parentActivityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
