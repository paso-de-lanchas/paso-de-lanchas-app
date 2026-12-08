-- ADR 0006: solicitudes de suspensión / servicio extraordinario entre muelles.
CREATE TYPE "service_request_kind" AS ENUM ('SUSPEND', 'RESUME', 'EXTRA_ON', 'EXTRA_OFF');
CREATE TYPE "service_request_status" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

CREATE TABLE "dock_service_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "service_request_kind" NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "extra_ends_at" TIMESTAMPTZ(6),
    "requesting_dock_id" UUID NOT NULL,
    "target_dock_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "status" "service_request_status" NOT NULL DEFAULT 'PENDING',
    "responded_by" UUID,
    "responded_at" TIMESTAMPTZ(6),
    "response_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dock_service_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dock_service_requests_distinct_docks" CHECK ("requesting_dock_id" <> "target_dock_id"),
    CONSTRAINT "dock_service_requests_extra_needs_end" CHECK ("kind" <> 'EXTRA_ON' OR "extra_ends_at" IS NOT NULL),
    CONSTRAINT "dock_service_requests_answer_consistent" CHECK (("status" = 'PENDING') = ("responded_at" IS NULL))
);

CREATE INDEX "dock_service_requests_target_dock_id_status_idx" ON "dock_service_requests"("target_dock_id", "status");
-- Un muelle solo puede tener una solicitud pendiente a la vez.
CREATE UNIQUE INDEX "dock_service_requests_one_pending_per_dock" ON "dock_service_requests"("requesting_dock_id") WHERE "status" = 'PENDING';

ALTER TABLE "dock_service_requests" ADD CONSTRAINT "dock_service_requests_requesting_dock_id_fkey" FOREIGN KEY ("requesting_dock_id") REFERENCES "docks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dock_service_requests" ADD CONSTRAINT "dock_service_requests_target_dock_id_fkey" FOREIGN KEY ("target_dock_id") REFERENCES "docks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dock_service_requests" ADD CONSTRAINT "dock_service_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dock_service_requests" ADD CONSTRAINT "dock_service_requests_responded_by_fkey" FOREIGN KEY ("responded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
