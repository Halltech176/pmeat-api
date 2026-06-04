CREATE TABLE "pm_assignments" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "pm_id" UUID NOT NULL,
  "assignee_id" UUID NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "pm_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pm_assignments_pm_id_assignee_id_key" ON "pm_assignments"("pm_id", "assignee_id");
CREATE INDEX "pm_assignments_pm_id_idx" ON "pm_assignments"("pm_id");
CREATE INDEX "pm_assignments_assignee_id_idx" ON "pm_assignments"("assignee_id");
CREATE INDEX "pm_assignments_created_by_id_idx" ON "pm_assignments"("created_by_id");

ALTER TABLE "pm_assignments"
  ADD CONSTRAINT "pm_assignments_pm_id_fkey"
  FOREIGN KEY ("pm_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pm_assignments"
  ADD CONSTRAINT "pm_assignments_assignee_id_fkey"
  FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pm_assignments"
  ADD CONSTRAINT "pm_assignments_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
