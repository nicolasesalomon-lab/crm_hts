CREATE TABLE "ActivityContact" (
  "activityId" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ActivityContact_pkey" PRIMARY KEY ("activityId", "contactId")
);

CREATE INDEX "ActivityContact_contactId_idx" ON "ActivityContact"("contactId");

ALTER TABLE "ActivityContact"
  ADD CONSTRAINT "ActivityContact_activityId_fkey"
  FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ActivityContact"
  ADD CONSTRAINT "ActivityContact_contactId_fkey"
  FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "ActivityContact" ("activityId", "contactId", "isPrimary", "createdAt")
SELECT "id", "contactId", true, CURRENT_TIMESTAMP
FROM "Activity"
WHERE "contactId" IS NOT NULL
ON CONFLICT ("activityId", "contactId") DO NOTHING;
