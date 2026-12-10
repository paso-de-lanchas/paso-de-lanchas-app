-- AlterTable
ALTER TABLE "departures" ADD COLUMN     "queue_exit_requested_at" TIMESTAMPTZ(6),
ADD COLUMN     "queue_exit_requested_by" UUID;

-- AddForeignKey
ALTER TABLE "departures" ADD CONSTRAINT "departures_queue_exit_requested_by_fkey" FOREIGN KEY ("queue_exit_requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
