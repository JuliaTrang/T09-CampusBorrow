-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('BORROWER', 'RESOURCE_MANAGER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('EQUIPMENT', 'ROOM');

-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('VISIBLE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "OperationalStatus" AS ENUM ('IN_SERVICE', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "EquipmentRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'ON_LOAN', 'RETURNED');

-- CreateEnum
CREATE TYPE "CancellationCause" AS ENUM ('BORROWER', 'STAFF_OUT_OF_SERVICE', 'SYSTEM_EXPIRY');

-- CreateEnum
CREATE TYPE "RoomBookingStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DaySession" AS ENUM ('MORNING', 'AFTERNOON');

-- CreateEnum
CREATE TYPE "TargetType" AS ENUM ('ACCOUNT', 'RESOURCE', 'EQUIPMENT_REQUEST', 'ROOM_BOOKING');

-- CreateEnum
CREATE TYPE "CorrectionOperation" AS ENUM ('CO_01_VOID_HANDOVER', 'CO_02_VOID_RETURN', 'CO_03_FIX_EVENT_TIME', 'CO_04_VOID_ROOM_APPROVAL');

-- CreateEnum
CREATE TYPE "HistoryEventType" AS ENUM ('ACCOUNT_REGISTERED', 'ACCOUNT_CREATED', 'ACCOUNT_DEACTIVATED', 'ACCOUNT_REACTIVATED', 'ROLE_CHANGED', 'PASSWORD_RESET', 'RESOURCE_CREATED', 'RESOURCE_UPDATED', 'VISIBILITY_CHANGED', 'OPERATIONAL_STATUS_CHANGED', 'EQ_REQUEST_SUBMITTED', 'EQ_REQUEST_APPROVED', 'EQ_REQUEST_REJECTED', 'EQ_REQUEST_AUTO_REJECTED', 'PICKUP_CHANGED', 'EQ_REQUEST_CANCELLED', 'EQ_REQUEST_EXPIRED', 'HANDOVER_RECORDED', 'RETURN_RECORDED', 'BOOKING_SUBMITTED', 'BOOKING_APPROVED', 'BOOKING_REJECTED', 'BOOKING_CANCELLED', 'STATE_CORRECTED');

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "username" VARCHAR(30) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL,
    "status" "AccountStatus" NOT NULL,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revoked_tokens" (
    "jti" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revoked_tokens_pkey" PRIMARY KEY ("jti")
);

-- CreateTable
CREATE TABLE "resources" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "type" "ResourceType" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "location" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "visibility" "Visibility" NOT NULL DEFAULT 'HIDDEN',
    "operational_status" "OperationalStatus" NOT NULL DEFAULT 'OUT_OF_SERVICE',
    "out_of_service_reason" VARCHAR(500) DEFAULT 'Awaiting readiness confirmation',
    "capacity" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_requests" (
    "id" UUID NOT NULL,
    "borrower_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "proposed_pickup_at" TIMESTAMPTZ(3) NOT NULL,
    "confirmed_pickup_at" TIMESTAMPTZ(3),
    "return_due_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "EquipmentRequestStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" VARCHAR(500),
    "handed_over_at" TIMESTAMPTZ(3),
    "handed_over_by" UUID,
    "returned_at" TIMESTAMPTZ(3),
    "returned_by" UUID,
    "cancellation_cause" "CancellationCause",
    "cancellation_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "periods" (
    "code" VARCHAR(2) NOT NULL,
    "session" "DaySession" NOT NULL,
    "start_time" TIME(0) NOT NULL,
    "end_time" TIME(0) NOT NULL,
    "seq" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "periods_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "room_bookings" (
    "id" UUID NOT NULL,
    "borrower_id" UUID NOT NULL,
    "resource_id" UUID NOT NULL,
    "booking_date" DATE NOT NULL,
    "first_period" VARCHAR(2) NOT NULL,
    "last_period" VARCHAR(2) NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "headcount" INTEGER NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "status" "RoomBookingStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" VARCHAR(500),
    "cancellation_reason" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "history_events" (
    "id" UUID NOT NULL,
    "event_type" "HistoryEventType" NOT NULL,
    "actor_id" UUID,
    "actor_role" "Role",
    "target_type" "TargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "resource_id" UUID,
    "from_state" VARCHAR(30),
    "to_state" VARCHAR(30),
    "reason" VARCHAR(500),
    "details" JSONB,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "history_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "state_corrections" (
    "id" UUID NOT NULL,
    "operation_code" "CorrectionOperation" NOT NULL,
    "admin_id" UUID NOT NULL,
    "history_event_id" UUID NOT NULL,
    "target_type" "TargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "applied_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "state_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_revoked_tokens_expires" ON "revoked_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "ix_revoked_tokens_account" ON "revoked_tokens"("account_id");

-- CreateIndex
CREATE INDEX "ix_eq_borrower_status_created" ON "equipment_requests"("borrower_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ix_eq_resource_status_created" ON "equipment_requests"("resource_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ix_eq_status_created" ON "equipment_requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "periods_seq_key" ON "periods"("seq");

-- CreateIndex
CREATE INDEX "ix_room_resource_date_status" ON "room_bookings"("resource_id", "booking_date", "status");

-- CreateIndex
CREATE INDEX "ix_room_status_created" ON "room_bookings"("status", "created_at");

-- CreateIndex
CREATE INDEX "ix_room_borrower_status_created" ON "room_bookings"("borrower_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ix_history_target_occurred" ON "history_events"("target_type", "target_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "ix_history_actor_occurred" ON "history_events"("actor_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "ix_history_resource_occurred" ON "history_events"("resource_id", "occurred_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "state_corrections_history_event_id_key" ON "state_corrections"("history_event_id");

-- CreateIndex
CREATE INDEX "ix_state_correction_target" ON "state_corrections"("target_type", "target_id", "applied_at" DESC);

-- AddForeignKey
ALTER TABLE "revoked_tokens" ADD CONSTRAINT "revoked_tokens_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_borrower_id_fkey" FOREIGN KEY ("borrower_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_handed_over_by_fkey" FOREIGN KEY ("handed_over_by") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_requests" ADD CONSTRAINT "equipment_requests_returned_by_fkey" FOREIGN KEY ("returned_by") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_borrower_id_fkey" FOREIGN KEY ("borrower_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_first_period_fkey" FOREIGN KEY ("first_period") REFERENCES "periods"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_last_period_fkey" FOREIGN KEY ("last_period") REFERENCES "periods"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "history_events" ADD CONSTRAINT "history_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "history_events" ADD CONSTRAINT "history_events_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_corrections" ADD CONSTRAINT "state_corrections_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_corrections" ADD CONSTRAINT "state_corrections_history_event_id_fkey" FOREIGN KEY ("history_event_id") REFERENCES "history_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written part (PA3 §5.3, ADR-004). Prisma cannot express these.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Case-insensitive uniqueness (BR-06, ADR-004)
CREATE UNIQUE INDEX "uq_accounts_username_ci" ON "accounts" (lower("username"));
CREATE UNIQUE INDEX "uq_accounts_email_ci" ON "accounts" (lower("email"));
CREATE UNIQUE INDEX "uq_resources_code_ci" ON "resources" (lower("code"));

-- At most one active reservation or loan per item, one active request per borrower and item
CREATE UNIQUE INDEX "ux_eq_active_resource" ON "equipment_requests" ("resource_id")
  WHERE "status" IN ('APPROVED', 'ON_LOAN');
CREATE UNIQUE INDEX "ux_eq_active_borrower_resource" ON "equipment_requests" ("borrower_id", "resource_id")
  WHERE "status" IN ('PENDING', 'APPROVED', 'ON_LOAN');

-- No two approved bookings of one room overlap; [start, end) lets bookings touch
ALTER TABLE "room_bookings" ADD CONSTRAINT "ex_room_approved_interval"
  EXCLUDE USING gist ("resource_id" WITH =, tstzrange("start_at", "end_at", '[)') WITH &&)
  WHERE ("status" = 'APPROVED');

ALTER TABLE "accounts"
  ADD CONSTRAINT "ck_accounts_username" CHECK ("username" ~ '^[A-Za-z0-9_]{3,30}$'),
  ADD CONSTRAINT "ck_accounts_display_name" CHECK (length(btrim("display_name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "ck_accounts_token_version" CHECK ("token_version" >= 0);

ALTER TABLE "resources"
  ADD CONSTRAINT "ck_resources_code" CHECK (length("code") BETWEEN 3 AND 30),
  ADD CONSTRAINT "ck_resources_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "ck_resources_location" CHECK (length(btrim("location")) BETWEEN 1 AND 200),
  ADD CONSTRAINT "ck_resources_out_of_service_reason"
    CHECK (("operational_status" = 'OUT_OF_SERVICE') = ("out_of_service_reason" IS NOT NULL)
      AND ("out_of_service_reason" IS NULL OR length(btrim("out_of_service_reason")) >= 1)),
  ADD CONSTRAINT "ck_resources_capacity"
    CHECK (CASE WHEN "type" = 'ROOM' THEN "capacity" IS NOT NULL AND "capacity" >= 1
                ELSE "capacity" IS NULL END),
  ADD CONSTRAINT "ck_resources_version" CHECK ("version" >= 1);

ALTER TABLE "equipment_requests"
  ADD CONSTRAINT "ck_eq_purpose" CHECK (length(btrim("purpose")) >= 1),
  ADD CONSTRAINT "ck_eq_interval" CHECK ("proposed_pickup_at" < "return_due_at"),
  ADD CONSTRAINT "ck_eq_handover" CHECK ("status" NOT IN ('ON_LOAN', 'RETURNED')
    OR ("handed_over_at" IS NOT NULL AND "handed_over_by" IS NOT NULL)),
  ADD CONSTRAINT "ck_eq_return" CHECK ("status" <> 'RETURNED'
    OR ("returned_at" IS NOT NULL AND "returned_by" IS NOT NULL)),
  ADD CONSTRAINT "ck_eq_version" CHECK ("version" >= 1);

ALTER TABLE "periods"
  ADD CONSTRAINT "ck_periods_time" CHECK ("start_time" < "end_time"),
  ADD CONSTRAINT "ck_periods_seq" CHECK ("seq" >= 1);

ALTER TABLE "room_bookings"
  ADD CONSTRAINT "ck_room_interval" CHECK ("start_at" < "end_at"),
  ADD CONSTRAINT "ck_room_headcount" CHECK ("headcount" >= 1),
  ADD CONSTRAINT "ck_room_purpose" CHECK (length(btrim("purpose")) >= 1),
  ADD CONSTRAINT "ck_room_version" CHECK ("version" >= 1);

ALTER TABLE "history_events"
  ADD CONSTRAINT "ck_history_actor_role" CHECK (("actor_id" IS NULL) = ("actor_role" IS NULL));

ALTER TABLE "state_corrections"
  ADD CONSTRAINT "ck_correction_target_type" CHECK ("target_type" IN ('EQUIPMENT_REQUEST', 'ROOM_BOOKING')),
  ADD CONSTRAINT "ck_correction_reason" CHECK (length(btrim("reason")) >= 1);

-- Cross-table rules a CHECK cannot read; the API maps these errors to 409 (ADR-004)
CREATE FUNCTION check_eq_resource_type() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "resources" WHERE "id" = NEW."resource_id" AND "type" = 'EQUIPMENT') THEN
    RAISE EXCEPTION 'resource is not equipment' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "trg_eq_resource_type"
  BEFORE INSERT OR UPDATE OF "resource_id" ON "equipment_requests"
  FOR EACH ROW EXECUTE FUNCTION check_eq_resource_type();

CREATE FUNCTION check_room_resource() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  room_capacity integer;
BEGIN
  SELECT "capacity" INTO room_capacity FROM "resources" WHERE "id" = NEW."resource_id" AND "type" = 'ROOM';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'resource is not a room' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."status" IN ('PENDING', 'APPROVED') AND NEW."headcount" > room_capacity THEN
    RAISE EXCEPTION 'headcount exceeds room capacity' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "trg_room_resource_check"
  BEFORE INSERT OR UPDATE OF "resource_id", "headcount", "status" ON "room_bookings"
  FOR EACH ROW EXECUTE FUNCTION check_room_resource();

-- Fixed timetable (BR-03, PA3 C-08): same rows in every environment, including production
INSERT INTO "periods" ("code", "session", "start_time", "end_time", "seq") VALUES
  ('P1', 'MORNING', '07:30', '08:15', 1),
  ('P2', 'MORNING', '08:15', '09:00', 2),
  ('P3', 'MORNING', '09:30', '10:15', 3),
  ('P4', 'MORNING', '10:15', '11:00', 4),
  ('P5', 'AFTERNOON', '13:30', '14:15', 5),
  ('P6', 'AFTERNOON', '14:15', '15:00', 6),
  ('P7', 'AFTERNOON', '15:30', '16:15', 7),
  ('P8', 'AFTERNOON', '16:15', '17:00', 8);
