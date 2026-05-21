UPDATE "Opportunity"
SET "stage" = 'CONTACTADO'::"OpportunityStage"
WHERE "stage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "Company"
SET "leadStage" = 'CONTACTADO'::"OpportunityStage"
WHERE "leadStage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "Contact"
SET "leadStage" = 'CONTACTADO'::"OpportunityStage"
WHERE "leadStage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "Opportunity"
SET "stage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "stage" = 'ON_HOLD';

UPDATE "Company"
SET "leadStage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "leadStage" = 'ON_HOLD';

UPDATE "Contact"
SET "leadStage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "leadStage" = 'ON_HOLD';

UPDATE "Opportunity"
SET
  "lostAt" = COALESCE("lostAt", "updatedAt", CURRENT_TIMESTAMP),
  "lostReason" = COALESCE("lostReason", 'Migración etapa perdida'),
  "stage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "stage" = 'PERDIDO';

UPDATE "Opportunity"
SET "stage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "stage" = 'GANADO';

UPDATE "Company"
SET "leadStage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "leadStage" IN ('GANADO', 'PERDIDO');

UPDATE "Contact"
SET "leadStage" = 'NEGOCIACION'::"OpportunityStage"
WHERE "leadStage" IN ('GANADO', 'PERDIDO');
