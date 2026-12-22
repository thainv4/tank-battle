-- AlterTable
ALTER TABLE "User" ADD COLUMN     "boom" VARCHAR(16) NOT NULL DEFAULT 'plain',
ADD COLUMN     "pattern" VARCHAR(16) NOT NULL DEFAULT 'plain',
ADD COLUMN     "track" VARCHAR(16) NOT NULL DEFAULT 'plain';

