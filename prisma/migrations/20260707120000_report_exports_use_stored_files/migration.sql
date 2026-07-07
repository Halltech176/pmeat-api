ALTER TABLE "report_exports"
ADD COLUMN "stored_file_id" UUID;

CREATE INDEX "report_exports_stored_file_id_idx"
ON "report_exports"("stored_file_id");

ALTER TABLE "report_exports"
ADD CONSTRAINT "report_exports_stored_file_id_fkey"
FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
