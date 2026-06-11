UPDATE "permissions"
SET
  "action" = 'workspaces.read',
  "description" = 'Read role-specific work queues',
  "module" = 'workspaces',
  "updated_at" = CURRENT_TIMESTAMP
WHERE "action" = 'dashboards.read';

INSERT INTO "permissions" ("id", "action", "description", "module", "created_at", "updated_at")
VALUES (
  gen_random_uuid(),
  'analytics.read',
  'Read role-scoped analytics',
  'analytics',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("action") DO UPDATE
SET
  "description" = EXCLUDED."description",
  "module" = EXCLUDED."module",
  "updated_at" = CURRENT_TIMESTAMP;

INSERT INTO "role_permissions" ("role_id", "permission_id", "created_at")
SELECT role."id", permission."id", CURRENT_TIMESTAMP
FROM "roles" role
CROSS JOIN "permissions" permission
WHERE role."name" IN ('ADMIN', 'SUPERVISOR', 'PM')
  AND permission."action" = 'analytics.read'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
