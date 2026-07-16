-- Repair databases that applied the lifecycle simplification before legacy
-- CANCELLED cycles were mapped to DRAFT. Cancellation metadata identifies them
-- after the old enum value has been removed.
UPDATE "assessment_cycles"
SET "status" = 'DRAFT',
    "published_at" = NULL,
    "published_by_id" = NULL,
    "closed_at" = NULL,
    "closed_by_id" = NULL,
    "cancelled_at" = NULL,
    "cancelled_by_id" = NULL,
    "cancellation_reason" = NULL
WHERE "cancelled_at" IS NOT NULL
   OR "cancelled_by_id" IS NOT NULL
   OR "cancellation_reason" IS NOT NULL;

-- Legacy SCHEDULED cycles are already represented as DRAFT after the enum
-- simplification. Remove stale publication/terminal metadata from every draft
-- so those records behave as genuine drafts.
UPDATE "assessment_cycles"
SET "published_at" = NULL,
    "published_by_id" = NULL,
    "closed_at" = NULL,
    "closed_by_id" = NULL,
    "cancelled_at" = NULL,
    "cancelled_by_id" = NULL,
    "cancellation_reason" = NULL
WHERE "status" = 'DRAFT';
