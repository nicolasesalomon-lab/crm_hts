-- Enum values must be committed before later migrations can use them.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'BRANCH_MANAGER';
ALTER TYPE "ProjectDocumentType" ADD VALUE IF NOT EXISTS 'INVOICE';
ALTER TYPE "ProjectDocumentType" ADD VALUE IF NOT EXISTS 'DELIVERY_NOTE';
