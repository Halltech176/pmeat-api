-- AlterEnum
ALTER TYPE "RoleName" ADD VALUE IF NOT EXISTS 'BA';

-- AlterTable
ALTER TABLE "users" ADD COLUMN "supervisor_id" UUID;

-- CreateIndex
CREATE INDEX "users_supervisor_id_status_idx" ON "users"("supervisor_id", "status");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
