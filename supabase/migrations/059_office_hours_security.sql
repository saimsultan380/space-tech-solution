-- ============================================
-- Office Hours Security & Login Logs System
-- ============================================
-- This migration adds office hours enforcement for dashboard access
-- and comprehensive login logging functionality.

-- ============================================
-- 1. Update attendance_settings table
-- ============================================

ALTER TABLE public.attendance_settings
  ADD COLUMN IF NOT EXISTS dashboard_login_start_time TIME NOT NULL DEFAULT '09:00:00',
  ADD COLUMN IF NOT EXISTS dashboard_login_end_time TIME NOT NULL DEFAULT '18:00:00',
  ADD COLUMN IF NOT EXISTS enforce_office_hours BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.attendance_settings.dashboard_login_start_time IS 'Time when non-admin users can start logging into dashboard';
COMMENT ON COLUMN public.attendance_settings.dashboard_login_end_time IS 'Time when non-admin users must stop accessing dashboard';
COMMENT ON COLUMN public.attendance_settings.enforce_office_hours IS 'Whether to enforce office hours for dashboard access (super_admin always exempt)';

-- ============================================
-- 2. Create login_logs table
-- ============================================

CREATE TABLE IF NOT EXISTS public.login_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL CHECK (status IN ('success', 'blocked_hours', 'blocked_inactive', 'failed', 'logout')),
  ip_address TEXT,
  user_agent TEXT,
  reason TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_login_logs_user_id ON public.login_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_login_logs_login_at ON public.login_logs(login_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_logs_status ON public.login_logs(status);
CREATE INDEX IF NOT EXISTS idx_login_logs_created_at ON public.login_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_logs_user_status ON public.login_logs(user_id, status);

COMMENT ON TABLE public.login_logs IS 'Tracks all dashboard login attempts and access events';
COMMENT ON COLUMN public.login_logs.status IS 'Login status: success, blocked_hours, blocked_inactive, failed, logout';
COMMENT ON COLUMN public.login_logs.metadata IS 'Additional metadata (location, device info, etc.)';

-- ============================================
-- 3. Create temporary_access table
-- ============================================

CREATE TABLE IF NOT EXISTS public.temporary_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  granted_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  reason TEXT,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_time_range CHECK (valid_until > valid_from)
);

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_temporary_access_user_id ON public.temporary_access(user_id);
CREATE INDEX IF NOT EXISTS idx_temporary_access_valid_from ON public.temporary_access(valid_from);
CREATE INDEX IF NOT EXISTS idx_temporary_access_valid_until ON public.temporary_access(valid_until);
CREATE INDEX IF NOT EXISTS idx_temporary_access_active ON public.temporary_access(user_id, revoked) WHERE NOT revoked;

COMMENT ON TABLE public.temporary_access IS 'Temporary access grants allowing users to login outside office hours';
COMMENT ON COLUMN public.temporary_access.used IS 'Whether this temporary access has been used';
COMMENT ON COLUMN public.temporary_access.revoked IS 'Whether this grant has been revoked by an admin';

-- Add trigger for updated_at
DROP TRIGGER IF EXISTS tr_temporary_access_updated_at ON public.temporary_access;
CREATE TRIGGER tr_temporary_access_updated_at
  BEFORE UPDATE ON public.temporary_access
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- 4. Database functions
-- ============================================

-- Function to check if current time is within office hours
CREATE OR REPLACE FUNCTION public.is_within_office_hours()
RETURNS BOOLEAN AS $$
DECLARE
  current_time_pak TIME;
  settings RECORD;
  is_enforced BOOLEAN;
BEGIN
  -- Get current time in Pakistan timezone
  current_time_pak := (NOW() AT TIME ZONE 'Asia/Karachi')::TIME;
  
  -- Get settings
  SELECT 
    dashboard_login_start_time,
    dashboard_login_end_time,
    enforce_office_hours
  INTO settings
  FROM public.attendance_settings
  WHERE id = 1;
  
  -- If not found or not enforced, allow access
  IF NOT FOUND OR NOT settings.enforce_office_hours THEN
    RETURN TRUE;
  END IF;
  
  -- Check if within hours
  RETURN current_time_pak >= settings.dashboard_login_start_time 
     AND current_time_pak <= settings.dashboard_login_end_time;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.is_within_office_hours() IS 'Checks if current Pakistan time is within configured office hours';

-- Function to check if user has valid temporary access
CREATE OR REPLACE FUNCTION public.has_temporary_access(p_user_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  now_ts TIMESTAMPTZ;
  has_access BOOLEAN;
BEGIN
  now_ts := NOW();
  
  SELECT EXISTS (
    SELECT 1
    FROM public.temporary_access
    WHERE user_id = p_user_id
      AND NOT revoked
      AND valid_from <= now_ts
      AND valid_until >= now_ts
  ) INTO has_access;
  
  RETURN has_access;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.has_temporary_access(UUID) IS 'Checks if user has an active temporary access grant';

-- Function to mark temporary access as used
CREATE OR REPLACE FUNCTION public.mark_temporary_access_used(p_user_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.temporary_access
  SET used = TRUE,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND NOT revoked
    AND NOT used
    AND valid_from <= NOW()
    AND valid_until >= NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.mark_temporary_access_used(UUID) IS 'Marks temporary access grant as used';

-- Function to get server time in Pakistan timezone
CREATE OR REPLACE FUNCTION public.get_server_time_pakistan()
RETURNS JSONB AS $$
DECLARE
  pak_time TIMESTAMPTZ;
  pak_time_parts TEXT[];
BEGIN
  pak_time := NOW() AT TIME ZONE 'Asia/Karachi';
  
  RETURN jsonb_build_object(
    'timestamp', pak_time,
    'iso', pak_time::TEXT,
    'date', pak_time::DATE,
    'time', pak_time::TIME,
    'timezone', 'Asia/Karachi'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.get_server_time_pakistan() IS 'Returns current server time in Pakistan timezone with components';

-- ============================================
-- 5. Row Level Security (RLS)
-- ============================================

-- Enable RLS on new tables
ALTER TABLE public.login_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.temporary_access ENABLE ROW LEVEL SECURITY;

-- Login Logs Policies
DROP POLICY IF EXISTS "Super admins can view all login logs" ON public.login_logs;
CREATE POLICY "Super admins can view all login logs"
  ON public.login_logs FOR SELECT
  TO authenticated
  USING (public.get_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Users can view their own login logs" ON public.login_logs;
CREATE POLICY "Users can view their own login logs"
  ON public.login_logs FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "System can insert login logs" ON public.login_logs;
CREATE POLICY "System can insert login logs"
  ON public.login_logs FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Temporary Access Policies
DROP POLICY IF EXISTS "Super admins can manage all temporary access" ON public.temporary_access;
CREATE POLICY "Super admins can manage all temporary access"
  ON public.temporary_access FOR ALL
  TO authenticated
  USING (public.get_user_role() = 'super_admin');

DROP POLICY IF EXISTS "Users can view their own temporary access" ON public.temporary_access;
CREATE POLICY "Users can view their own temporary access"
  ON public.temporary_access FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ============================================
-- 6. Sample data and default values
-- ============================================

-- Set default office hours if not already set
UPDATE public.attendance_settings
SET 
  dashboard_login_start_time = '09:00:00',
  dashboard_login_end_time = '18:00:00',
  enforce_office_hours = FALSE
WHERE id = 1;

-- ============================================
-- 7. Grants
-- ============================================

GRANT SELECT ON public.login_logs TO authenticated;
GRANT INSERT ON public.login_logs TO authenticated;
GRANT SELECT ON public.temporary_access TO authenticated;
GRANT ALL ON public.temporary_access TO authenticated;

-- Grant execute on functions
GRANT EXECUTE ON FUNCTION public.is_within_office_hours() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_temporary_access(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_temporary_access_used(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_server_time_pakistan() TO authenticated;
