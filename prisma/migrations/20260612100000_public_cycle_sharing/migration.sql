ALTER TABLE "assessment_cycles"
ADD COLUMN "public_share_token_hash" TEXT,
ADD COLUMN "public_share_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "public_shared_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "assessment_cycles_public_share_token_hash_key"
ON "assessment_cycles"("public_share_token_hash");
