-- ============================================
-- Overnight PKT Shift (8:00 PM - 5:00 AM) & Office Hours Fix
-- ============================================

-- 1. Update attendance_settings row (id = 1) to Pakistan overnight shift (8:00 PM - 5:00 AM, late after 8:10 PM)
UPDATE public.attendance_settings
SET
  shift_start_time = '20:00:00',
  late_after_time = '20:10:00',
  shift_end_time = '05:00:00',
  checkout_latest_time = '08:00:00',
  dashboard_login_start_time = '19:00:00',
  dashboard_login_end_time = '06:00:00',
  updated_at = NOW()
WHERE id = 1;

-- 2. Fix is_within_office_hours() to support overnight windows (e.g. 19:00:00 -> 06:00:00 PKT)
CREATE OR REPLACE FUNCTION public.is_within_office_hours()
RETURNS BOOLEAN AS $$
DECLARE
  current_time_pak TIME;
  settings RECORD;
BEGIN
  current_time_pak := (NOW() AT TIME ZONE 'Asia/Karachi')::TIME;

  SELECT
    dashboard_login_start_time,
    dashboard_login_end_time,
    enforce_office_hours
  INTO settings
  FROM public.attendance_settings
  WHERE id = 1;

  IF NOT FOUND OR NOT settings.enforce_office_hours THEN
    RETURN TRUE;
  END IF;

  IF settings.dashboard_login_start_time = settings.dashboard_login_end_time THEN
    RETURN TRUE;
  ELSIF settings.dashboard_login_start_time < settings.dashboard_login_end_time THEN
    RETURN current_time_pak >= settings.dashboard_login_start_time
       AND current_time_pak <= settings.dashboard_login_end_time;
  ELSE
    RETURN current_time_pak >= settings.dashboard_login_start_time
        OR current_time_pak <= settings.dashboard_login_end_time;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
