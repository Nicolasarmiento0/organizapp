-- Migración V7: Bloque Universidad estilo Notion (Ramos y Evaluaciones con recordatorios diarios 09:00 AM)

CREATE TABLE IF NOT EXISTS university_courses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'sand',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_dirty INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_university_courses_user_updated ON university_courses(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_university_courses_dirty ON university_courses(is_dirty);

CREATE TABLE IF NOT EXISTS university_evaluations (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reminder_enabled INTEGER NOT NULL DEFAULT 1,
  reminder_time TEXT NOT NULL DEFAULT '09:00',
  notify_last_day_evening INTEGER NOT NULL DEFAULT 1,
  timezone TEXT NOT NULL DEFAULT 'America/Santiago',
  last_notified_date TEXT,
  last_evening_notified_date TEXT,
  notes TEXT,
  completed_at INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_dirty INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_university_evals_user_updated ON university_evaluations(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_university_evals_course ON university_evaluations(course_id);
CREATE INDEX IF NOT EXISTS idx_university_evals_pending_dates ON university_evaluations(status, reminder_enabled, start_date, end_date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_university_evals_dirty ON university_evaluations(is_dirty);
