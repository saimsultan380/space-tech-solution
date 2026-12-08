-- ============================================
-- Office Network (Public IP Allowlist) Security
-- ============================================
-- Note: Web browsers cannot read hardware MAC addresses; Public IP allowlisting
-- verifies that employees are connected to the office internet/Wi-Fi.

ALTER TABLE public.attendance_settings
  ADD COLUMN IF NOT EXISTS allowed_office_ips TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS enforce_office_network BOOLEAN NOT NULL DEFAULT FALSE;
