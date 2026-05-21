-- Branch-managed project closure and terminal opportunity outcomes.
CREATE TABLE IF NOT EXISTS "Branch" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Branch_key_key" ON "Branch"("key");

INSERT INTO "Branch" ("id", "key", "name", "isActive")
VALUES
  ('branch_buenos_aires', 'BUENOS_AIRES', 'Buenos Aires', true),
  ('branch_tierra_del_fuego', 'TIERRA_DEL_FUEGO', 'Tierra del Fuego', true)
ON CONFLICT ("key") DO UPDATE SET
  "name" = EXCLUDED."name",
  "isActive" = EXCLUDED."isActive",
  "updatedAt" = CURRENT_TIMESTAMP;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "branchId" TEXT;
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "branchId" TEXT;
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "lostAt" TIMESTAMP(3);
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "lostByUserId" TEXT;
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "lostReason" TEXT;
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "lostNotes" TEXT;
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "branchId" TEXT;
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "invoiceDueDate" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "User_branchId_idx" ON "User"("branchId");
CREATE INDEX IF NOT EXISTS "Opportunity_branchId_idx" ON "Opportunity"("branchId");
CREATE INDEX IF NOT EXISTS "Opportunity_lostAt_idx" ON "Opportunity"("lostAt");
CREATE INDEX IF NOT EXISTS "Opportunity_lostByUserId_idx" ON "Opportunity"("lostByUserId");
CREATE INDEX IF NOT EXISTS "Project_branchId_idx" ON "Project"("branchId");
CREATE INDEX IF NOT EXISTS "Project_invoiceDueDate_idx" ON "Project"("invoiceDueDate");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_branchId_fkey') THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Opportunity_branchId_fkey') THEN
    ALTER TABLE "Opportunity"
      ADD CONSTRAINT "Opportunity_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Opportunity_lostByUserId_fkey') THEN
    ALTER TABLE "Opportunity"
      ADD CONSTRAINT "Opportunity_lostByUserId_fkey"
      FOREIGN KEY ("lostByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Project_branchId_fkey') THEN
    ALTER TABLE "Project"
      ADD CONSTRAINT "Project_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Initial branch allocation requested by HTS.
UPDATE "User"
SET "branchId" = 'branch_tierra_del_fuego'
WHERE lower("email") = 'miguel.c@htsarg.com'
  OR lower("fullName") LIKE '%miguel%camano%'
  OR lower("fullName") LIKE '%miguel%camaño%';

UPDATE "User"
SET "branchId" = 'branch_buenos_aires'
WHERE lower("email") IN ('nicolas.salomon@htsarg.com', 'gaston.hervidas@htsarg.com')
  OR lower("fullName") LIKE '%nicolas%salomon%'
  OR lower("fullName") LIKE '%nicolás%salomón%'
  OR lower("fullName") LIKE '%gaston%hervidas%'
  OR lower("fullName") LIKE '%gastón%hervidas%';

UPDATE "User"
SET "branchId" = 'branch_buenos_aires', "role" = 'BRANCH_MANAGER'
WHERE lower("fullName") = 'gastón artigas'
  OR lower("fullName") = 'gaston artigas';

UPDATE "User"
SET "branchId" = 'branch_tierra_del_fuego', "role" = 'BRANCH_MANAGER'
WHERE lower("fullName") = 'lucas montenegro';

UPDATE "Opportunity" AS o
SET "branchId" = u."branchId"
FROM "User" AS u
WHERE o."ownerUserId" = u."id"
  AND u."branchId" IS NOT NULL
  AND o."branchId" IS NULL;

UPDATE "Project" AS p
SET "branchId" = COALESCE(
  o."branchId",
  (SELECT u."branchId" FROM "User" AS u WHERE u."id" = p."ownerUserId")
)
FROM "Opportunity" AS o
WHERE p."opportunityId" = o."id"
  AND p."branchId" IS NULL
  AND COALESCE(
    o."branchId",
    (SELECT u."branchId" FROM "User" AS u WHERE u."id" = p."ownerUserId")
  ) IS NOT NULL;

-- Pipeline no longer uses terminal states. Historical terminal outcomes become fields/links.
UPDATE "Opportunity"
SET
  "lostAt" = COALESCE("lostAt", "updatedAt", CURRENT_TIMESTAMP),
  "lostReason" = COALESCE("lostReason", 'Otro'),
  "stage" = 'NEGOCIACION'
WHERE "stage" = 'PERDIDO';

UPDATE "Opportunity"
SET "stage" = 'NEGOCIACION'
WHERE "stage" = 'GANADO';

UPDATE "Company"
SET "leadStage" = 'NEGOCIACION'
WHERE "leadStage" IN ('GANADO', 'PERDIDO');

UPDATE "Contact"
SET "leadStage" = 'NEGOCIACION'
WHERE "leadStage" IN ('GANADO', 'PERDIDO');
