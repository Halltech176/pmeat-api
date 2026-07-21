CREATE TABLE "lci_ba_assignments" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "lci_id" UUID NOT NULL,
  "ba_id" UUID NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "lci_ba_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "lci_ba_assignments_lci_id_ba_id_key"
  ON "lci_ba_assignments"("lci_id", "ba_id");
CREATE INDEX "lci_ba_assignments_lci_id_idx" ON "lci_ba_assignments"("lci_id");
CREATE INDEX "lci_ba_assignments_ba_id_idx" ON "lci_ba_assignments"("ba_id");
CREATE INDEX "lci_ba_assignments_created_by_id_idx"
  ON "lci_ba_assignments"("created_by_id");

ALTER TABLE "lci_ba_assignments"
  ADD CONSTRAINT "lci_ba_assignments_lci_id_fkey"
  FOREIGN KEY ("lci_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lci_ba_assignments"
  ADD CONSTRAINT "lci_ba_assignments_ba_id_fkey"
  FOREIGN KEY ("ba_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lci_ba_assignments"
  ADD CONSTRAINT "lci_ba_assignments_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
