-- AlterTable
ALTER TABLE "departures" ADD COLUMN     "seat_release_requested_at" TIMESTAMPTZ(6),
ADD COLUMN     "seat_release_requested_by" UUID;

-- AddForeignKey
ALTER TABLE "departures" ADD CONSTRAINT "departures_seat_release_requested_by_fkey" FOREIGN KEY ("seat_release_requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
