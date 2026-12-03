-- CreateEnum
CREATE TYPE "announcement_icon" AS ENUM ('INFO', 'RAIN', 'STORM', 'WIND', 'FOG', 'WAVES', 'HEAT', 'MAINTENANCE', 'SCHEDULE');

-- AlterTable
ALTER TABLE "announcements" ADD COLUMN "icon" "announcement_icon" NOT NULL DEFAULT 'INFO';
