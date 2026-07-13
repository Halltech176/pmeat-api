ALTER TABLE "learning_resources" ADD COLUMN "stored_file_id" UUID;

CREATE INDEX "learning_resources_stored_file_id_idx"
ON "learning_resources"("stored_file_id");

ALTER TABLE "learning_resources"
ADD CONSTRAINT "learning_resources_stored_file_id_fkey"
FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
