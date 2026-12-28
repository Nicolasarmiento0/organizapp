-- Migración V10: Turnos extras / modificaciones de jornada, configuración de nómina (corte modificable + CLP) y columnas de horas extras en reportes mensuales

ALTER TABLE work_blocks ADD COLUMN shift_kind TEXT NOT NULL DEFAULT 'regular';
ALTER TABLE work_blocks ADD COLUMN extra_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE work_blocks ADD COLUMN planned_start_time TEXT;
ALTER TABLE work_blocks ADD COLUMN planned_end_time TEXT;
ALTER TABLE work_blocks ADD COLUMN planned_title TEXT;
ALTER TABLE work_blocks ADD COLUMN overtime_notes TEXT;

CREATE TABLE IF NOT EXISTS payroll_settings (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  default_cutoff_day INTEGER NOT NULL DEFAULT 28,
  cutoff_overrides_json TEXT NOT NULL DEFAULT '{}',
  weekly_hours_regime INTEGER NOT NULL DEFAULT 42,
  ordinary_hourly_rate INTEGER NOT NULL DEFAULT 3072,
  overtime_multiplier_percent INTEGER NOT NULL DEFAULT 150,
  custom_overtime_hourly_rate INTEGER,
  is_dirty INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payroll_settings_user_updated
  ON payroll_settings(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_payroll_settings_dirty
  ON payroll_settings(is_dirty);

ALTER TABLE monthly_reports ADD COLUMN period_start_date_key TEXT;
ALTER TABLE monthly_reports ADD COLUMN period_end_date_key TEXT;
ALTER TABLE monthly_reports ADD COLUMN extra_shifts_days_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE monthly_reports ADD COLUMN extra_minutes_total INTEGER NOT NULL DEFAULT 0;
ALTER TABLE monthly_reports ADD COLUMN estimated_overtime_pay_clp INTEGER NOT NULL DEFAULT 0;
