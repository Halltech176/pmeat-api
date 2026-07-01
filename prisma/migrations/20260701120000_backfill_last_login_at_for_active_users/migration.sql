UPDATE "users"
SET "last_login_at" = "updated_at"
WHERE "status" = 'active'
  AND "last_login_at" IS NULL;
