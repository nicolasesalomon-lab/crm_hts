-- Historical schema drift guard: these objects exist in the Prisma schema but
-- were not represented in the original migration history.
DO $$ BEGIN
  CREATE TYPE "ContactStage" AS ENUM ('PROSPECTO', 'CONTACTADO', 'NEGOCIACION', 'CERRADO');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "stage" "ContactStage" NOT NULL DEFAULT 'PROSPECTO';
ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "position" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "Contact_stage_position_idx" ON "Contact"("stage", "position");

CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");
CREATE INDEX IF NOT EXISTS "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PasswordResetToken_userId_fkey'
  ) THEN
    ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USD', 'ARS');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVO', 'EN_PAUSA', 'CANCELADO', 'FINALIZADO', 'CERRADO_COBRADO');

-- CreateEnum
CREATE TYPE "InternalTaskStatus" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'DEVUELTA', 'REASIGNADA', 'RESUELTA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "CommitmentStatus" AS ENUM ('PENDIENTE', 'CONFIRMADO', 'SUPERADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SalesProjectionStatus" AS ENUM ('BORRADOR', 'ACTIVA', 'CERRADA');

-- CreateEnum
CREATE TYPE "AttachmentStorageProvider" AS ENUM ('LOCAL', 'GOOGLE_DRIVE');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "departmentId" TEXT;

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN "currency" "Currency" NOT NULL DEFAULT 'USD',
ADD COLUMN "ownerUserId" TEXT;

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN "medium" TEXT,
ADD COLUMN "projectId" TEXT,
ADD COLUMN "reason" TEXT;

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactRole" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactRole_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Department" ("id", "key", "name", "description", "position", "updatedAt")
VALUES
  ('department-admin', 'ADMINISTRACION_GERENCIA', 'Administración/Gerencia', 'Dueños, gerencia y validaciones críticas.', 10, CURRENT_TIMESTAMP),
  ('department-sales', 'VENTAS', 'Ventas', 'Equipo comercial y seguimiento de oportunidades.', 20, CURRENT_TIMESTAMP),
  ('department-comex', 'COMEX', 'Comex', 'Importación, logística y tiempos de entrega.', 30, CURRENT_TIMESTAMP),
  ('department-engineering', 'INGENIERIA', 'Ingeniería', 'Factibilidad, solución técnica y documentación.', 40, CURRENT_TIMESTAMP);

INSERT INTO "ContactRole" ("id", "key", "label", "description", "position", "updatedAt")
VALUES
  ('contact-role-principal', 'PRINCIPAL', 'Principal', 'Contacto principal de la oportunidad.', 10, CURRENT_TIMESTAMP),
  ('contact-role-decision-maker', 'DECISOR', 'Decisor', 'Persona con poder de decisión.', 20, CURRENT_TIMESTAMP),
  ('contact-role-technical', 'TECNICO', 'Técnico', 'Referente técnico del cliente.', 30, CURRENT_TIMESTAMP),
  ('contact-role-purchasing', 'COMPRAS', 'Compras', 'Referente de compras o abastecimiento.', 40, CURRENT_TIMESTAMP),
  ('contact-role-user', 'USUARIO', 'Usuario', 'Usuario operativo o beneficiario de la solución.', 50, CURRENT_TIMESTAMP),
  ('contact-role-other', 'OTRO', 'Otro', 'Rol no clasificado.', 60, CURRENT_TIMESTAMP);

-- CreateTable
CREATE TABLE "OpportunityContact" (
    "opportunityId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "roleId" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityContact_pkey" PRIMARY KEY ("opportunityId","contactId")
);

-- CreateTable
CREATE TABLE "OpportunityCollaborator" (
    "opportunityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "departmentId" TEXT,
    "roleLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityCollaborator_pkey" PRIMARY KEY ("opportunityId","userId")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "title" TEXT NOT NULL,
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVO',
    "currency" "Currency" NOT NULL DEFAULT 'USD',
    "amountNet" DECIMAL(12,2) NOT NULL,
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amountGross" DECIMAL(12,2) NOT NULL,
    "purchaseOrderNumber" TEXT,
    "purchaseOrderDate" TIMESTAMP(3),
    "expectedDeliveryDate" TIMESTAMP(3),
    "committedDeliveryDate" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "collectedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectCollaborator" (
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "departmentId" TEXT,
    "roleLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectCollaborator_pkey" PRIMARY KEY ("projectId","userId")
);

-- CreateTable
CREATE TABLE "InternalTask" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "projectId" TEXT,
    "activityId" TEXT,
    "parentTaskId" TEXT,
    "requesterUserId" TEXT,
    "assigneeUserId" TEXT,
    "assigneeDepartmentId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "InternalTaskStatus" NOT NULL DEFAULT 'PENDIENTE',
    "priority" "Priority" NOT NULL DEFAULT 'MEDIA',
    "neededBy" TIMESTAMP(3),
    "response" TEXT,
    "respondedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InternalTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Commitment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "projectId" TEXT,
    "taskId" TEXT,
    "createdByUserId" TEXT,
    "ownerUserId" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3),
    "status" "CommitmentStatus" NOT NULL DEFAULT 'CONFIRMADO',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Commitment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityAttachment" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "uploadedByUserId" TEXT,
    "storageProvider" "AttachmentStorageProvider" NOT NULL DEFAULT 'LOCAL',
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "driveFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "departmentId" TEXT,
    "taskId" TEXT,
    "opportunityId" TEXT,
    "projectId" TEXT,
    "commitmentId" TEXT,
    "type" TEXT NOT NULL,
    "severity" "NotificationSeverity" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT,
    "dueAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesProjectionPlan" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "baseYear" INTEGER NOT NULL,
    "globalIncreasePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "status" "SalesProjectionStatus" NOT NULL DEFAULT 'BORRADOR',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesProjectionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesProjectionLine" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "baseAmountNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "baseAmountGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "globalIncreasePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "overrideIncreasePct" DECIMAL(5,2),
    "projectedAmountNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "projectedAmountGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesProjectionLine_pkey" PRIMARY KEY ("id")
);

INSERT INTO "OpportunityContact" ("opportunityId", "contactId", "roleId", "isPrimary", "createdAt")
SELECT "id", "contactId", 'contact-role-principal', true, CURRENT_TIMESTAMP
FROM "Opportunity"
WHERE "contactId" IS NOT NULL
ON CONFLICT ("opportunityId", "contactId") DO NOTHING;

-- CreateIndex
CREATE UNIQUE INDEX "Department_key_key" ON "Department"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ContactRole_key_key" ON "ContactRole"("key");

-- CreateIndex
CREATE INDEX "OpportunityContact_contactId_idx" ON "OpportunityContact"("contactId");

-- CreateIndex
CREATE INDEX "OpportunityContact_roleId_idx" ON "OpportunityContact"("roleId");

-- CreateIndex
CREATE INDEX "OpportunityCollaborator_userId_idx" ON "OpportunityCollaborator"("userId");

-- CreateIndex
CREATE INDEX "OpportunityCollaborator_departmentId_idx" ON "OpportunityCollaborator"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Project_opportunityId_key" ON "Project"("opportunityId");

-- CreateIndex
CREATE INDEX "Project_companyId_idx" ON "Project"("companyId");

-- CreateIndex
CREATE INDEX "Project_ownerUserId_idx" ON "Project"("ownerUserId");

-- CreateIndex
CREATE INDEX "Project_status_idx" ON "Project"("status");

-- CreateIndex
CREATE INDEX "ProjectCollaborator_userId_idx" ON "ProjectCollaborator"("userId");

-- CreateIndex
CREATE INDEX "ProjectCollaborator_departmentId_idx" ON "ProjectCollaborator"("departmentId");

-- CreateIndex
CREATE INDEX "InternalTask_companyId_idx" ON "InternalTask"("companyId");

-- CreateIndex
CREATE INDEX "InternalTask_opportunityId_idx" ON "InternalTask"("opportunityId");

-- CreateIndex
CREATE INDEX "InternalTask_projectId_idx" ON "InternalTask"("projectId");

-- CreateIndex
CREATE INDEX "InternalTask_activityId_idx" ON "InternalTask"("activityId");

-- CreateIndex
CREATE INDEX "InternalTask_parentTaskId_idx" ON "InternalTask"("parentTaskId");

-- CreateIndex
CREATE INDEX "InternalTask_requesterUserId_idx" ON "InternalTask"("requesterUserId");

-- CreateIndex
CREATE INDEX "InternalTask_assigneeUserId_idx" ON "InternalTask"("assigneeUserId");

-- CreateIndex
CREATE INDEX "InternalTask_assigneeDepartmentId_idx" ON "InternalTask"("assigneeDepartmentId");

-- CreateIndex
CREATE INDEX "InternalTask_status_neededBy_idx" ON "InternalTask"("status", "neededBy");

-- CreateIndex
CREATE INDEX "Commitment_companyId_idx" ON "Commitment"("companyId");

-- CreateIndex
CREATE INDEX "Commitment_opportunityId_idx" ON "Commitment"("opportunityId");

-- CreateIndex
CREATE INDEX "Commitment_projectId_idx" ON "Commitment"("projectId");

-- CreateIndex
CREATE INDEX "Commitment_taskId_idx" ON "Commitment"("taskId");

-- CreateIndex
CREATE INDEX "Commitment_createdByUserId_idx" ON "Commitment"("createdByUserId");

-- CreateIndex
CREATE INDEX "Commitment_ownerUserId_idx" ON "Commitment"("ownerUserId");

-- CreateIndex
CREATE INDEX "Commitment_status_dueDate_idx" ON "Commitment"("status", "dueDate");

-- CreateIndex
CREATE INDEX "ActivityAttachment_activityId_idx" ON "ActivityAttachment"("activityId");

-- CreateIndex
CREATE INDEX "ActivityAttachment_uploadedByUserId_idx" ON "ActivityAttachment"("uploadedByUserId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_departmentId_readAt_idx" ON "Notification"("departmentId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_taskId_idx" ON "Notification"("taskId");

-- CreateIndex
CREATE INDEX "Notification_commitmentId_idx" ON "Notification"("commitmentId");

-- CreateIndex
CREATE INDEX "Notification_severity_dueAt_idx" ON "Notification"("severity", "dueAt");

-- CreateIndex
CREATE INDEX "SalesProjectionPlan_baseYear_idx" ON "SalesProjectionPlan"("baseYear");

-- CreateIndex
CREATE INDEX "SalesProjectionPlan_createdByUserId_idx" ON "SalesProjectionPlan"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesProjectionPlan_year_key" ON "SalesProjectionPlan"("year");

-- CreateIndex
CREATE INDEX "SalesProjectionLine_companyId_idx" ON "SalesProjectionLine"("companyId");

-- CreateIndex
CREATE INDEX "SalesProjectionLine_currency_idx" ON "SalesProjectionLine"("currency");

-- CreateIndex
CREATE UNIQUE INDEX "SalesProjectionLine_planId_companyId_currency_key" ON "SalesProjectionLine"("planId", "companyId", "currency");

-- CreateIndex
CREATE INDEX "User_departmentId_idx" ON "User"("departmentId");

-- CreateIndex
CREATE INDEX "Opportunity_ownerUserId_idx" ON "Opportunity"("ownerUserId");

-- CreateIndex
CREATE INDEX "Activity_projectId_idx" ON "Activity"("projectId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityContact" ADD CONSTRAINT "OpportunityContact_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityContact" ADD CONSTRAINT "OpportunityContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityContact" ADD CONSTRAINT "OpportunityContact_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "ContactRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityCollaborator" ADD CONSTRAINT "OpportunityCollaborator_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityCollaborator" ADD CONSTRAINT "OpportunityCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityCollaborator" ADD CONSTRAINT "OpportunityCollaborator_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCollaborator" ADD CONSTRAINT "ProjectCollaborator_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCollaborator" ADD CONSTRAINT "ProjectCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectCollaborator" ADD CONSTRAINT "ProjectCollaborator_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "InternalTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_assigneeUserId_fkey" FOREIGN KEY ("assigneeUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InternalTask" ADD CONSTRAINT "InternalTask_assigneeDepartmentId_fkey" FOREIGN KEY ("assigneeDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "InternalTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commitment" ADD CONSTRAINT "Commitment_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAttachment" ADD CONSTRAINT "ActivityAttachment_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAttachment" ADD CONSTRAINT "ActivityAttachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "InternalTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_commitmentId_fkey" FOREIGN KEY ("commitmentId") REFERENCES "Commitment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesProjectionPlan" ADD CONSTRAINT "SalesProjectionPlan_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesProjectionLine" ADD CONSTRAINT "SalesProjectionLine_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SalesProjectionPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesProjectionLine" ADD CONSTRAINT "SalesProjectionLine_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
