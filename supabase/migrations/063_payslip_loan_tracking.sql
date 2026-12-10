-- ============================================
-- Employee Loan Tracking on Payslips
-- ============================================
ALTER TABLE public.payslips
  ADD COLUMN IF NOT EXISTS total_loan NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_loan NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remaining_loan NUMERIC NOT NULL DEFAULT 0;
