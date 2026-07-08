UPDATE "users"
SET "locked_until" = NULL
WHERE "locked_until" IS NOT NULL;
