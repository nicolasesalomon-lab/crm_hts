CREATE TYPE "ChangeProposalEntityType" AS ENUM ('OPPORTUNITY', 'PROJECT');

CREATE TYPE "ChangeProposalStatus" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA');

CREATE TABLE "ChangeProposal" (
  "id" TEXT NOT NULL,
  "entityType" "ChangeProposalEntityType" NOT NULL,
  "opportunityId" TEXT,
  "projectId" TEXT,
  "requesterUserId" TEXT,
  "reviewerUserId" TEXT,
  "status" "ChangeProposalStatus" NOT NULL DEFAULT 'PENDIENTE',
  "title" TEXT NOT NULL,
  "beforePayload" JSONB NOT NULL,
  "afterPayload" JSONB NOT NULL,
  "diffPayload" JSONB,
  "response" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ChangeProposal_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Notification" ADD COLUMN "changeProposalId" TEXT;

CREATE INDEX "ChangeProposal_entityType_status_idx" ON "ChangeProposal"("entityType", "status");
CREATE INDEX "ChangeProposal_opportunityId_idx" ON "ChangeProposal"("opportunityId");
CREATE INDEX "ChangeProposal_projectId_idx" ON "ChangeProposal"("projectId");
CREATE INDEX "ChangeProposal_requesterUserId_idx" ON "ChangeProposal"("requesterUserId");
CREATE INDEX "ChangeProposal_reviewerUserId_idx" ON "ChangeProposal"("reviewerUserId");
CREATE INDEX "Notification_changeProposalId_idx" ON "Notification"("changeProposalId");

ALTER TABLE "ChangeProposal" ADD CONSTRAINT "ChangeProposal_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChangeProposal" ADD CONSTRAINT "ChangeProposal_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChangeProposal" ADD CONSTRAINT "ChangeProposal_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChangeProposal" ADD CONSTRAINT "ChangeProposal_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_changeProposalId_fkey" FOREIGN KEY ("changeProposalId") REFERENCES "ChangeProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
