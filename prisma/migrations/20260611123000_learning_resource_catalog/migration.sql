-- AlterTable
ALTER TABLE "recommended_learning_resources" ADD COLUMN     "source_resource_id" UUID;

-- CreateTable
CREATE TABLE "learning_resources" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "provider" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "competency_tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_resources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_resources_is_active_provider_idx" ON "learning_resources"("is_active", "provider");

-- CreateIndex
CREATE INDEX "learning_resources_created_by_id_idx" ON "learning_resources"("created_by_id");

-- CreateIndex
CREATE INDEX "recommended_learning_resources_source_resource_id_idx" ON "recommended_learning_resources"("source_resource_id");

-- AddForeignKey
ALTER TABLE "recommended_learning_resources" ADD CONSTRAINT "recommended_learning_resources_source_resource_id_fkey" FOREIGN KEY ("source_resource_id") REFERENCES "learning_resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_resources" ADD CONSTRAINT "learning_resources_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

