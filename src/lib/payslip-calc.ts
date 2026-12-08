/**
 * Shared payslip earnings & deductions math (client + server).
 *
 * Rules:
 * - 1 Late Attendance = 350 PKR fine
 * - 1 Leave = Basic Salary / 30
 * - Deductions = Advance + Late Fine + Leave Deduction + Loan + Other Deductions
 * - Earnings = Basic Salary + Commission (+ Allowances if any)
 * - Net Pay = Total Earnings - Total Deductions
 *
 * Note: The `bonus` database column stores `Loan` (renamed in UI/PDF).
 */

export const LATE_FINE_PKR = 350;
export const LEAVE_SALARY_DIVISOR = 30;

export interface PayslipCalcInput {
  basic_salary?: number | string | null;
  allowances?: number | string | null;
  commission?: number | string | null;
  advance?: number | string | null;
  late_attendance?: number | string | null;
  leaves?: number | string | null;
  /** Stored in `bonus` column (repurposed as Loan). */
  bonus?: number | string | null;
  deductions?: number | string | null;
}

export interface PayslipCalcResult {
  basicSalary: number;
  allowances: number;
  commission: number;
  advance: number;
  lateCount: number;
  lateFine: number;
  leaveCount: number;
  perLeaveAmount: number;
  leaveDeduction: number;
  loan: number;
  otherDeductions: number;
  totalEarnings: number;
  totalDeductions: number;
  netPay: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computePayslipTotals(input: PayslipCalcInput): PayslipCalcResult {
  const basicSalary = Math.max(0, Number(input.basic_salary || 0));
  const allowances = Math.max(0, Number(input.allowances || 0));
  const commission = Math.max(0, Number(input.commission || 0));
  const advance = Math.max(0, Number(input.advance || 0));
  const lateCount = Math.max(0, Number(input.late_attendance || 0));
  const leaveCount = Math.max(0, Number(input.leaves || 0));
  const loan = Math.max(0, Number(input.bonus || 0));
  const otherDeductions = Math.max(0, Number(input.deductions || 0));

  const lateFine = round2(lateCount * LATE_FINE_PKR);
  const perLeaveAmount = basicSalary > 0 ? round2(basicSalary / LEAVE_SALARY_DIVISOR) : 0;
  const leaveDeduction = round2((basicSalary / LEAVE_SALARY_DIVISOR) * leaveCount);

  const totalEarnings = round2(basicSalary + allowances + commission);
  const totalDeductions = round2(
    advance + lateFine + leaveDeduction + loan + otherDeductions,
  );
  const netPay = round2(totalEarnings - totalDeductions);

  return {
    basicSalary,
    allowances,
    commission,
    advance,
    lateCount,
    lateFine,
    leaveCount,
    perLeaveAmount,
    leaveDeduction,
    loan,
    otherDeductions,
    totalEarnings,
    totalDeductions,
    netPay,
  };
}
