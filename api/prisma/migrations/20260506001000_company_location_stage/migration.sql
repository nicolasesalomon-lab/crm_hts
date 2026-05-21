ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "province" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "leadStage" "OpportunityStage";

CREATE INDEX IF NOT EXISTS "Company_leadStage_idx" ON "Company"("leadStage");

WITH ranked_contact_stage AS (
  SELECT
    "companyId",
    "leadStage",
    ROW_NUMBER() OVER (
      PARTITION BY "companyId"
      ORDER BY
        CASE "leadStage"
          WHEN 'GANADO' THEN 9
          WHEN 'NEGOCIACION' THEN 8
          WHEN 'PROPUESTA_ENVIADA' THEN 7
          WHEN 'REUNION_REALIZADA' THEN 6
          WHEN 'REUNION_AGENDADA' THEN 5
          WHEN 'CALIFICADO' THEN 4
          WHEN 'CONTACTADO' THEN 3
          WHEN 'NUEVO' THEN 2
          WHEN 'PERDIDO' THEN 1
          ELSE 0
        END DESC,
        "updatedAt" DESC
    ) AS stage_rank
  FROM "Contact"
  WHERE "leadStage" IS NOT NULL
)
UPDATE "Company"
SET "leadStage" = ranked_contact_stage."leadStage"
FROM ranked_contact_stage
WHERE "Company"."id" = ranked_contact_stage."companyId"
  AND ranked_contact_stage.stage_rank = 1
  AND "Company"."leadStage" IS NULL;
