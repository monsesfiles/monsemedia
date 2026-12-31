-- Staging only: this outbox is a plan, not a sender queue.
CREATE TABLE IF NOT EXISTS mm_booking_reminder_plan (
 appointment_id TEXT NOT NULL,
 appointment_revision TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('week','day','morning')),
 due_at INTEGER NOT NULL CHECK(due_at>=0),
 expires_at INTEGER NOT NULL CHECK(expires_at>due_at),
 state TEXT NOT NULL DEFAULT 'planned' CHECK(state IN('planned','cancelled')),
 PRIMARY KEY(appointment_id,appointment_revision,kind)
);
CREATE INDEX IF NOT EXISTS mm_booking_reminder_due ON mm_booking_reminder_plan(state,due_at,expires_at);
