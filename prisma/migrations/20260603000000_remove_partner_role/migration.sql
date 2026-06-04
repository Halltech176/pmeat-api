DELETE FROM "role_permissions"
WHERE "role_id" IN (
  SELECT "id" FROM "roles" WHERE "name" = 'PARTNER'
);

DELETE FROM "user_roles"
WHERE "role_id" IN (
  SELECT "id" FROM "roles" WHERE "name" = 'PARTNER'
);

DELETE FROM "roles"
WHERE "name" = 'PARTNER';

CREATE TYPE "RoleName_new" AS ENUM ('ADMIN', 'SUPERVISOR', 'PM', 'BA', 'LCI');

ALTER TABLE "roles"
ALTER COLUMN "name" TYPE "RoleName_new"
USING ("name"::text::"RoleName_new");

DROP TYPE "RoleName";

ALTER TYPE "RoleName_new" RENAME TO "RoleName";
