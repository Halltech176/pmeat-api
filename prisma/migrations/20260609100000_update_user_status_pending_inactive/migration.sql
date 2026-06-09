ALTER TYPE "UserStatus" RENAME VALUE 'invited' TO 'pending';
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'inactive';
