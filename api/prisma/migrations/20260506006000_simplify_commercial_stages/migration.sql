UPDATE "Opportunity"
SET "stage" = 'CONTACTADO'::"OpportunityStage"
WHERE "stage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "Company"
SET "leadStage" = 'CONTACTADO'::"OpportunityStage"
WHERE "leadStage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "Contact"
SET "leadStage" = 'CONTACTADO'::"OpportunityStage"
WHERE "leadStage" IN ('REUNION_AGENDADA', 'REUNION_REALIZADA');

UPDATE "SystemSetting" settings
SET
  "value" = jsonb_set(
    settings."value",
    '{reasons}',
    (
      SELECT jsonb_agg(
        CASE
          WHEN reason = '"Negociación"'::jsonb THEN '"Negociación en curso"'::jsonb
          ELSE reason
        END
      )
      FROM jsonb_array_elements(settings."value"->'reasons') AS reason
    ),
    false
  ),
  "updatedAt" = CURRENT_TIMESTAMP
WHERE settings."key" = 'activity_catalog'
  AND jsonb_typeof(settings."value"->'reasons') = 'array'
  AND settings."value"->'reasons' @> '["Negociación"]'::jsonb;
