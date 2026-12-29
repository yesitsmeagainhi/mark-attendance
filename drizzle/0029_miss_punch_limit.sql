-- Monthly miss-punch limit. A request beyond the limit can be allowed, denied,
-- or denied with a half-day cut (the day is then paid as a half day).
ALTER TABLE miss_punch_requests ADD COLUMN half_day_cut INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
INSERT OR IGNORE INTO attendance_rules (id, label, description, value_type, default_value, category, sort_order)
VALUES (
  'miss_punch_monthly_limit',
  'Miss punches allowed per month (days)',
  'Days per month an employee can request a miss punch for before going over the limit. Punch IN and OUT for the same date count as one, and denied requests count too. Beyond this, the admin can allow the request, deny it, or deny it and count the day as a half day. 0 = no limit.',
  'number',
  '2',
  'attendance',
  60
);
