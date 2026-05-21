ALTER TABLE "Project"
ADD COLUMN IF NOT EXISTS "invoiceNumber" TEXT,
ADD COLUMN IF NOT EXISTS "invoiceDate" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "billingNotes" TEXT;

CREATE INDEX IF NOT EXISTS "Project_invoiceNumber_idx" ON "Project"("invoiceNumber");
