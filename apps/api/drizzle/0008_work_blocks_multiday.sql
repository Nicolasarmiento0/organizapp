-- Migración V9: Soporte para eventos multi-día en `work_blocks` (vacaciones, viajes, eventos)

ALTER TABLE work_blocks ADD COLUMN end_date_key TEXT;

CREATE INDEX IF NOT EXISTS idx_work_blocks_user_range
  ON work_blocks(user_id, date_key, end_date_key);
