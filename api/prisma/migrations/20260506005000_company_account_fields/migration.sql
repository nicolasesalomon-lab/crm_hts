ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "accountType" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "relationshipStatus" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "accountPotential" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "priority" "Priority";
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "ownerName" TEXT;

CREATE INDEX IF NOT EXISTS "Company_accountType_idx" ON "Company"("accountType");
CREATE INDEX IF NOT EXISTS "Company_relationshipStatus_idx" ON "Company"("relationshipStatus");
CREATE INDEX IF NOT EXISTS "Company_priority_idx" ON "Company"("priority");
CREATE INDEX IF NOT EXISTS "Company_ownerName_idx" ON "Company"("ownerName");

WITH ranked_contacts AS (
  SELECT
    c."companyId",
    c."priority",
    c."ownerName",
    c."potentialValue",
    ROW_NUMBER() OVER (
      PARTITION BY c."companyId"
      ORDER BY c."updatedAt" DESC, c."createdAt" DESC, c."id"
    ) AS rn
  FROM "Contact" c
)
UPDATE "Company" co
SET
  "accountType" = COALESCE(
    co."accountType",
    CASE WHEN co."leadStage" = 'GANADO' THEN 'Cliente' ELSE 'Prospecto' END
  ),
  "relationshipStatus" = COALESCE(
    NULLIF(co."relationshipStatus", ''),
    CASE
      WHEN co."leadStage" = 'GANADO' THEN 'Activo'
      WHEN co."leadStage" IN (
        'CONTACTADO',
        'CALIFICADO',
        'REUNION_AGENDADA',
        'REUNION_REALIZADA',
        'PROPUESTA_ENVIADA',
        'NEGOCIACION'
      ) THEN 'En desarrollo'
      ELSE 'Sin gestionar'
    END
  ),
  "accountPotential" = COALESCE(
    NULLIF(co."accountPotential", ''),
    CASE
      WHEN ranked_contacts."potentialValue" >= 500000 THEN 'Alto'
      WHEN ranked_contacts."potentialValue" >= 150000 THEN 'Medio'
      ELSE 'Medio'
    END
  ),
  "priority" = COALESCE(co."priority", ranked_contacts."priority", 'MEDIA'::"Priority"),
  "ownerName" = COALESCE(NULLIF(co."ownerName", ''), NULLIF(ranked_contacts."ownerName", ''), 'Sin asignar')
FROM ranked_contacts
WHERE ranked_contacts."companyId" = co."id"
  AND ranked_contacts.rn = 1;

UPDATE "Company"
SET
  "accountType" = COALESCE(
    NULLIF("accountType", ''),
    CASE WHEN "leadStage" = 'GANADO' THEN 'Cliente' ELSE 'Prospecto' END
  ),
  "relationshipStatus" = COALESCE(
    NULLIF("relationshipStatus", ''),
    CASE
      WHEN "leadStage" = 'GANADO' THEN 'Activo'
      WHEN "leadStage" IN (
        'CONTACTADO',
        'CALIFICADO',
        'REUNION_AGENDADA',
        'REUNION_REALIZADA',
        'PROPUESTA_ENVIADA',
        'NEGOCIACION'
      ) THEN 'En desarrollo'
      ELSE 'Sin gestionar'
    END
  ),
  "accountPotential" = COALESCE(NULLIF("accountPotential", ''), 'Medio'),
  "priority" = COALESCE("priority", 'MEDIA'::"Priority"),
  "ownerName" = COALESCE(NULLIF("ownerName", ''), 'Sin asignar')
WHERE
  "accountType" IS NULL
  OR "accountType" = ''
  OR "relationshipStatus" IS NULL
  OR "relationshipStatus" = ''
  OR "accountPotential" IS NULL
  OR "accountPotential" = ''
  OR "priority" IS NULL
  OR "ownerName" IS NULL
  OR "ownerName" = '';

UPDATE "Company"
SET "relationshipStatus" = 'En desarrollo'
WHERE "relationshipStatus" = 'En prospección';
