-- Migración V9: Reportes Mensuales automáticos (generados día 30 de cada mes / 28 en febrero)

CREATE TABLE IF NOT EXISTS monthly_reports (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  month_key TEXT NOT NULL,
  cutoff_date_key TEXT NOT NULL,
  worked_holidays_count INTEGER NOT NULL DEFAULT 0,
  events_count INTEGER NOT NULL DEFAULT 0,
  habits_completion_percent INTEGER NOT NULL DEFAULT 0,
  habits_completed_count INTEGER NOT NULL DEFAULT 0,
  habits_scheduled_count INTEGER NOT NULL DEFAULT 0,
  evaluations_completed INTEGER NOT NULL DEFAULT 0,
  evaluations_total INTEGER NOT NULL DEFAULT 0,
  reminders_completed INTEGER NOT NULL DEFAULT 0,
  reminders_total INTEGER NOT NULL DEFAULT 0,
  summary_text TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  generated_at INTEGER NOT NULL,
  is_dirty INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_user_updated
  ON monthly_reports(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_user_month
  ON monthly_reports(user_id, month_key);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_dirty
  ON monthly_reports(is_dirty);
