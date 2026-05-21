CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

INSERT INTO "SystemSetting" ("key", "value", "description", "updatedAt")
VALUES (
    'alert_thresholds',
    '{"taskDueSoonDays":7,"commitmentDueSoonDays":7,"opportunityStaleDays":30,"projectNoActivityDays":14,"finalizedCollectionDays":0}'::jsonb,
    'Umbrales operativos para generar alertas visuales del CRM',
    CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO NOTHING;
