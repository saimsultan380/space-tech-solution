"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/loading";
import {
  createPayslip,
  updatePayslip,
  getEmployeeRevenueAndChargebacks,
  getPayslipAttendanceSummary,
  getEmployeeLoanSummary,
} from "@/lib/actions/payslips";
import type { Payslip, PayslipStatus } from "@/lib/types";
import { formatCnic, cn } from "@/lib/utils";
import { computePayslipTotals, LATE_FINE_PKR } from "@/lib/payslip-calc";
import { RefreshCw, TrendingUp, Check, AlertTriangle } from "@/components/ui/icons";

interface EmployeeOption {
  id: string;
  full_name: string;
  role: string;
  employee_id?: string | null;
  preferred_currency?: string | null;
  joining_date?: string | null;
  category?: string | null;
  department?: string | null;
  job_position?: string | null;
  father_name?: string | null;
  cnic?: string | null;
  address?: string | null;
  pay_days?: number | null;
  pay_rate?: number | null;
  gross_pay?: number | null;
  basic_salary?: number | null;
  paid_through?: string | null;
  bank_account_no?: string | null;
  bank_branch?: string | null;
}

interface PayslipFormDialogProps {
  open: boolean;
  onClose: () => void;
  employees: EmployeeOption[];
  mode?: "create" | "edit";
  initialPayslip?: Payslip | null;
}

export function PayslipFormDialog({
  open,
  onClose,
  employees,
  mode = "create",
  initialPayslip = null,
}: PayslipFormDialogProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoCalculating, setAutoCalculating] = useState(false);
  const [fetchingAttendance, setFetchingAttendance] = useState(false);
  const [revenueSummary, setRevenueSummary] = useState<{
    sales_count: number;
    chargebacks_count: number;
    commission_pkr?: number;
    cb_start_date?: string;
    cb_end_date?: string;
    prior_negative_balance?: number;
    prior_month_label?: string;
    has_negative_trail?: boolean;
  } | null>(null);

  const initialEmployeeId =
    initialPayslip?.employee_id_display ||
    initialPayslip?.user?.employee_id ||
    "";

  const [form, setForm] = useState({
    user_id: initialPayslip?.user_id || "",
    period_start: initialPayslip?.period_start || "",
    period_end: initialPayslip?.period_end || "",
    pay_date: initialPayslip?.pay_date || "",
    basic_salary: initialPayslip ? String(initialPayslip.basic_salary) : "",
    allowances: initialPayslip ? String(initialPayslip.allowances) : "0",
    deductions: initialPayslip ? String(initialPayslip.deductions) : "0",
    bonus: initialPayslip ? String(initialPayslip.bonus) : "0",
    total_loan: initialPayslip?.total_loan ? String(initialPayslip.total_loan) : "0",
    status: initialPayslip?.status || "processed",
    // New fields
    employee_id_display: initialEmployeeId,
    joining_date: initialPayslip?.joining_date || "",
    category: initialPayslip?.category || "Permanent",
    department: initialPayslip?.department || "",
    job_position: initialPayslip?.job_position || "",
    father_name: initialPayslip?.father_name || "",
    pay_days: initialPayslip ? String(initialPayslip.pay_days) : "30",
    cnic_no: formatCnic(initialPayslip?.cnic_no || ""),
    address: initialPayslip?.address || "",
    pay_rate: initialPayslip ? String(initialPayslip.pay_rate) : "0",
    gross_pay: initialPayslip ? String(initialPayslip.gross_pay) : "0",
    monthly_revenue: initialPayslip
      ? String(initialPayslip.monthly_revenue)
      : "0",
    chargeback_amount: initialPayslip
      ? String(initialPayslip.chargeback_amount)
      : "0",
    remaining: initialPayslip ? String(initialPayslip.remaining) : "0",
    commission: initialPayslip ? String(initialPayslip.commission) : "0",
    advance: initialPayslip ? String(initialPayslip.advance) : "0",
    late_attendance: initialPayslip
      ? String(initialPayslip.late_attendance)
      : "0",
    leaves: initialPayslip ? String(initialPayslip.leaves) : "0",
    paid_through: initialPayslip?.paid_through || "Bank",
    bank_account_no: initialPayslip?.bank_account_no || "",
    bank_branch: initialPayslip?.bank_branch || "",
  });

  useEffect(() => {
    const userEmployeeId = initialPayslip?.user?.employee_id || "";
    const storedEmployeeId = initialPayslip?.employee_id_display || "";
    const resolvedEmployeeId = storedEmployeeId || userEmployeeId;

    setForm({
      user_id: initialPayslip?.user_id || "",
      period_start: initialPayslip?.period_start || "",
      period_end: initialPayslip?.period_end || "",
      pay_date: initialPayslip?.pay_date || "",
      basic_salary: initialPayslip ? String(initialPayslip.basic_salary) : "",
      allowances: initialPayslip ? String(initialPayslip.allowances) : "0",
      deductions: initialPayslip ? String(initialPayslip.deductions) : "0",
      bonus: initialPayslip ? String(initialPayslip.bonus) : "0",
      total_loan: initialPayslip?.total_loan ? String(initialPayslip.total_loan) : "0",
      status: initialPayslip?.status || "processed",
      // New fields
      employee_id_display: resolvedEmployeeId,
      joining_date: initialPayslip?.joining_date || "",
      category: initialPayslip?.category || "Permanent",
      department: initialPayslip?.department || "",
      job_position: initialPayslip?.job_position || "",
      father_name: initialPayslip?.father_name || "",
      pay_days: initialPayslip ? String(initialPayslip.pay_days) : "30",
      cnic_no: formatCnic(initialPayslip?.cnic_no || ""),
      address: initialPayslip?.address || "",
      pay_rate: initialPayslip ? String(initialPayslip.pay_rate) : "0",
      gross_pay: initialPayslip ? String(initialPayslip.gross_pay) : "0",
      monthly_revenue: initialPayslip
        ? String(initialPayslip.monthly_revenue)
        : "0",
      chargeback_amount: initialPayslip
        ? String(initialPayslip.chargeback_amount)
        : "0",
      remaining: initialPayslip ? String(initialPayslip.remaining) : "0",
      commission: initialPayslip ? String(initialPayslip.commission) : "0",
      advance: initialPayslip ? String(initialPayslip.advance) : "0",
      late_attendance: initialPayslip
        ? String(initialPayslip.late_attendance)
        : "0",
      leaves: initialPayslip ? String(initialPayslip.leaves) : "0",
      paid_through: initialPayslip?.paid_through || "Bank",
      bank_account_no: initialPayslip?.bank_account_no || "",
      bank_branch: initialPayslip?.bank_branch || "",
    });
  }, [initialPayslip, open]);

  const employeeMap = useMemo(() => {
    const map = new Map<string, EmployeeOption>();
    employees.forEach((emp) => map.set(emp.id, emp));
    return map;
  }, [employees]);

  const calculateRevenueAndChargebacks = useCallback(
    async (
      userId: string,
      start: string,
      end: string,
      syncCommission = false,
    ) => {
      if (!userId || !start || !end) return;
      setAutoCalculating(true);
      try {
        const [revData, attData] = await Promise.all([
          getEmployeeRevenueAndChargebacks({
            user_id: userId,
            period_start: start,
            period_end: end,
          }),
          getPayslipAttendanceSummary({
            user_id: userId,
            period_start: start,
            period_end: end,
          }),
        ]);

        setRevenueSummary({
          sales_count: revData.sales_count,
          chargebacks_count: revData.chargebacks_count,
          commission_pkr: revData.commission_pkr,
          cb_start_date: revData.cb_start_date,
          cb_end_date: revData.cb_end_date,
          prior_negative_balance: revData.prior_negative_balance,
          prior_month_label: revData.prior_month_label,
          has_negative_trail: revData.has_negative_trail,
        });

        setForm((prev) => {
          const remainingStr = String(revData.remaining);
          const commissionStr = String(revData.commission_pkr);
          return {
            ...prev,
            monthly_revenue: String(revData.monthly_revenue),
            chargeback_amount: String(revData.chargeback_amount),
            remaining: remainingStr,
            commission: commissionStr,
            late_attendance: String(attData.late_attendance),
            leaves: String(attData.leaves),
          };
        });
      } catch (err) {
        console.error("[calculateRevenueAndChargebacks] error:", err);
      } finally {
        setAutoCalculating(false);
      }
    },
    [],
  );

  const handleFetchAttendance = async () => {
    if (!form.user_id || !form.period_start || !form.period_end) return;
    setFetchingAttendance(true);
    try {
      const attData = await getPayslipAttendanceSummary({
        user_id: form.user_id,
        period_start: form.period_start,
        period_end: form.period_end,
      });
      setForm((prev) => ({
        ...prev,
        late_attendance: String(attData.late_attendance),
        leaves: String(attData.leaves),
      }));
    } catch (err) {
      console.error("[handleFetchAttendance] error:", err);
    } finally {
      setFetchingAttendance(false);
    }
  };

  const lastAutoKeyRef = useRef<string>("");

  useEffect(() => {
    if (mode !== "create") return;
    if (!form.user_id || !form.period_start || !form.period_end) return;

    const key = `${form.user_id}_${form.period_start}_${form.period_end}`;
    if (lastAutoKeyRef.current === key) return;
    lastAutoKeyRef.current = key;

    void calculateRevenueAndChargebacks(
      form.user_id,
      form.period_start,
      form.period_end,
      true,
    );
  }, [form.user_id, form.period_start, form.period_end, mode, calculateRevenueAndChargebacks]);

  const [previousPaidLoan, setPreviousPaidLoan] = useState(0);

  useEffect(() => {
    if (!open || !form.user_id) {
      setPreviousPaidLoan(0);
      return;
    }
    let cancelled = false;
    void getEmployeeLoanSummary(form.user_id, initialPayslip?.id).then((res) => {
      if (cancelled) return;
      setPreviousPaidLoan(res.previous_paid_loan);
      if (mode === "create" && res.total_loan > 0) {
        setForm((prev) => ({
          ...prev,
          total_loan: String(res.total_loan),
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, form.user_id, mode, initialPayslip?.id]);

  useEffect(() => {
    if (mode === "create" && form.user_id) {
      const emp = employeeMap.get(form.user_id);
      if (emp) {
        setForm((prev) => ({
          ...prev,
          employee_id_display: emp.employee_id || "",
          joining_date: emp.joining_date || "",
          category: emp.category || "Permanent",
          department: emp.department || "",
          job_position: emp.job_position || "",
          father_name: emp.father_name || "",
          cnic_no: formatCnic(emp.cnic || ""),
          address: emp.address || "",
          pay_days: emp.pay_days?.toString() || "30",
          pay_rate: emp.pay_rate?.toString() || "0",
          gross_pay: emp.gross_pay?.toString() || "0",
          basic_salary: emp.basic_salary?.toString() || "",
          paid_through: emp.paid_through || "Bank",
          bank_account_no: emp.bank_account_no || "",
          bank_branch: emp.bank_branch || "",
        }));
      }
    }
  }, [form.user_id, mode, employeeMap]);

  const employeeOptions = employees.map((emp) => ({
    value: emp.id,
    label: `${emp.full_name} (${emp.role === "sales_agent" ? "Sales Agent" : "Processor"})`,
  }));

  const selectedEmployee = employeeMap.get(form.user_id);
  const calc = computePayslipTotals({
    basic_salary: form.basic_salary,
    allowances: form.allowances,
    commission: form.commission,
    advance: form.advance,
    late_attendance: form.late_attendance,
    leaves: form.leaves,
    bonus: form.bonus, // stored as Loan
    deductions: form.deductions,
  });
  const netPay = calc.netPay;
  const totalLoanNum = Math.max(0, Number(form.total_loan || 0));
  const paidLoanAfterThis = Math.round((previousPaidLoan + calc.loan) * 100) / 100;
  const remainingLoanAfterThis = Math.max(0, Math.round((totalLoanNum - paidLoanAfterThis) * 100) / 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const payload = {
        user_id: form.user_id,
        period_start: form.period_start,
        period_end: form.period_end,
        pay_date: form.pay_date,
        basic_salary: Number(form.basic_salary || 0),
        allowances: Number(form.allowances || 0),
        deductions: Number(form.deductions || 0),
        bonus: Number(form.bonus || 0),
        total_loan: Number(form.total_loan || 0),
        currency: "PKR",
        status: form.status as "processed" | "paid",
        // New fields
        employee_id_display: form.employee_id_display,
        joining_date: form.joining_date,
        category: form.category,
        department: form.department,
        job_position: form.job_position,
        father_name: form.father_name,
        pay_days: Number(form.pay_days || 0),
        cnic_no: form.cnic_no,
        address: form.address,
        pay_rate: Number(form.pay_rate || 0),
        gross_pay: Number(form.gross_pay || 0),
        monthly_revenue: Number(form.monthly_revenue || 0),
        chargeback_amount: Number(form.chargeback_amount || 0),
        remaining: Number(form.remaining || 0),
        commission: Number(form.commission || 0),
        advance: Number(form.advance || 0),
        late_attendance: Number(form.late_attendance || 0),
        leaves: Number(form.leaves || 0),
        paid_through: form.paid_through,
        bank_account_no: form.bank_account_no,
        bank_branch: form.bank_branch,
      };

      if (mode === "edit" && initialPayslip) {
        await updatePayslip({ id: initialPayslip.id, ...payload });
      } else {
        await createPayslip(payload);
      }
      onClose();
      if (mode !== "edit") {
        setForm({
          user_id: "",
          period_start: "",
          period_end: "",
          pay_date: "",
          basic_salary: "",
          allowances: "0",
          deductions: "0",
          bonus: "0",
          total_loan: "0",
          status: "processed",
          employee_id_display: "",
          joining_date: "",
          category: "Permanent",
          department: "",
          job_position: "",
          father_name: "",
          pay_days: "30",
          cnic_no: "",
          address: "",
          pay_rate: "0",
          gross_pay: "0",
          monthly_revenue: "0",
          chargeback_amount: "0",
          remaining: "0",
          commission: "0",
          advance: "0",
          late_attendance: "0",
          leaves: "0",
          paid_through: "Bank",
          bank_account_no: "",
          bank_branch: "",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save payslip");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-3xl">
      <DialogHeader>
        <DialogTitle>
          {mode === "edit" ? "Edit Payslip" : "Generate Payslip"}
        </DialogTitle>
      </DialogHeader>

      <form
        onSubmit={handleSubmit}
        className="mt-4 space-y-6 overflow-y-auto px-1 pb-4"
        style={{ maxHeight: "calc(100vh - 200px)" }}
      >
        {/* Basic Info */}
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Basic Information
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="user_id"
              label="Employee"
              options={employeeOptions}
              placeholder="Select employee"
              value={form.user_id}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, user_id: e.target.value }))
              }
              required
            />
            <div className="space-y-1.5">
              <Input
                id="employee_id_display"
                label="Employee ID"
                value={form.employee_id_display || "—"}
                disabled
                className="bg-muted/50 font-mono font-semibold"
              />
              <p className="text-xs text-muted-foreground">
                {mode === "edit"
                  ? "Value stored on this payslip when it was created or last saved."
                  : "Taken from the employee’s profile (auto-generated ID). Edit it only under Users if it must change."}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <DateField
              id="period_start"
              label="Period Start"
              value={form.period_start}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, period_start: value }))
              }
              required
            />
            <DateField
              id="period_end"
              label="Period End"
              value={form.period_end}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, period_end: value }))
              }
              required
            />
            <DateField
              id="pay_date"
              label="Pay Date"
              value={form.pay_date}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, pay_date: value }))
              }
              required
            />
          </div>
        </div>

        {/* Employee Details */}
        <div className="space-y-4 pt-4 border-t border-border">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Employee Profile Details
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="father_name"
              label="Father Name"
              value={form.father_name}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, father_name: e.target.value }))
              }
            />
            <Input
              id="cnic_no"
              label="CNIC No"
              placeholder="XXXXX-XXXXXXX-X"
              value={form.cnic_no}
              maxLength={15}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  cnic_no: formatCnic(e.target.value),
                }))
              }
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <DateField
              id="joining_date"
              label="Joining Date"
              value={form.joining_date}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, joining_date: value }))
              }
            />
            <Select
              id="category"
              label="Category"
              options={[
                { value: "Permanent", label: "Permanent" },
                { value: "Contract", label: "Contract" },
              ]}
              value={form.category}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, category: e.target.value }))
              }
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="department"
              label="Department"
              placeholder="e.g. Sales Department"
              value={form.department}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, department: e.target.value }))
              }
            />
            <Input
              id="job_position"
              label="Job Position"
              placeholder="e.g. Customer Sales Representative"
              value={form.job_position}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, job_position: e.target.value }))
              }
            />
          </div>
          <Input
            id="address"
            label="Address"
            value={form.address}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, address: e.target.value }))
            }
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              id="pay_days"
              label="Pay Days"
              type="number"
              value={form.pay_days}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, pay_days: e.target.value }))
              }
            />
            <Input
              id="pay_rate"
              label="Pay Rate"
              type="number"
              value={form.pay_rate}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, pay_rate: e.target.value }))
              }
            />
            <Input
              id="gross_pay"
              label="Gross Pay"
              type="number"
              value={form.gross_pay}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, gross_pay: e.target.value }))
              }
            />
          </div>
        </div>

        {/* Revenue Section */}
        <div className="space-y-4 pt-4 border-t border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Revenue Tracking
              </h3>
              <p className="text-xs text-muted-foreground">
                Auto-deducts agent chargebacks from monthly sales to compute remaining balance.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs font-medium border-border/80 hover:bg-muted/50"
              onClick={() =>
                void calculateRevenueAndChargebacks(
                  form.user_id,
                  form.period_start,
                  form.period_end,
                  false,
                )
              }
              disabled={
                autoCalculating ||
                !form.user_id ||
                !form.period_start ||
                !form.period_end
              }
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", autoCalculating && "animate-spin")}
              />
              <span>
                {autoCalculating ? "Fetching..." : "Auto-Fetch from Sales"}
              </span>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              id="monthly_revenue"
              label="Monthly Revenue (USD $)"
              type="number"
              step="0.01"
              value={form.monthly_revenue}
              onChange={(e) =>
                setForm((prev) => {
                  const rev = Number(e.target.value || 0);
                  const cb = Number(prev.chargeback_amount || 0);
                  const priorNeg = Number(revenueSummary?.prior_negative_balance || 0);
                  const diff = Number((rev - cb - priorNeg).toFixed(2));
                  const commPkr = diff >= 100 ? Math.floor(diff / 100) * 1000 : 0;
                  return {
                    ...prev,
                    monthly_revenue: e.target.value,
                    remaining: String(diff),
                    commission: String(commPkr),
                  };
                })
              }
            />
            <Input
              id="chargeback_amount"
              label="Chargeback Amount (USD $)"
              type="number"
              step="0.01"
              value={form.chargeback_amount}
              onChange={(e) =>
                setForm((prev) => {
                  const cb = Number(e.target.value || 0);
                  const rev = Number(prev.monthly_revenue || 0);
                  const priorNeg = Number(revenueSummary?.prior_negative_balance || 0);
                  const diff = Number((rev - cb - priorNeg).toFixed(2));
                  const commPkr = diff >= 100 ? Math.floor(diff / 100) * 1000 : 0;
                  return {
                    ...prev,
                    chargeback_amount: e.target.value,
                    remaining: String(diff),
                    commission: String(commPkr),
                  };
                })
              }
            />
            <Input
              id="remaining"
              label="Remaining Net (USD $)"
              type="number"
              step="0.01"
              value={form.remaining}
              onChange={(e) =>
                setForm((prev) => {
                  const rem = Number(e.target.value || 0);
                  const commPkr = rem >= 100 ? Math.floor(rem / 100) * 1000 : 0;
                  return {
                    ...prev,
                    remaining: e.target.value,
                    commission: String(commPkr),
                  };
                })
              }
            />
          </div>

          <div className="rounded-lg border border-border/60 bg-muted/30 p-3.5 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <TrendingUp className="h-4 w-4 text-primary" />
                <span>Auto Commission & Net Pay Summary</span>
              </div>
              <span className="text-[11px] text-muted-foreground font-mono bg-background/50 px-2 py-0.5 rounded border border-border/50">
                Rate: $100 USD = 1,000 PKR (under $100 excluded)
              </span>
            </div>

            {revenueSummary?.has_negative_trail && (revenueSummary.prior_negative_balance || 0) > 0 ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Prior Month Negative Balance Carryover ({revenueSummary.prior_month_label})</span>
                </div>
                <p className="mt-1 text-[11px] text-destructive/90">
                  This agent carried over a negative balance of <strong>-${revenueSummary.prior_negative_balance?.toFixed(2)} USD</strong> from {revenueSummary.prior_month_label || "the previous month"}. This trail has been automatically deducted from this month&apos;s net remaining.
                </p>
              </div>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2 pt-1">
              <div className="rounded border border-border/50 bg-background/60 p-2.5 space-y-1">
                <p className="font-semibold text-foreground text-[11px] uppercase tracking-wide">
                  Revenue Tracking (USD)
                </p>
                <p className="text-muted-foreground">
                  Sales ({form.period_start || "Start"} to {form.period_end || "End"}):{" "}
                  <strong className="text-foreground">
                    ${Number(form.monthly_revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </p>
                <p className="text-muted-foreground">
                  Chargebacks ({revenueSummary?.cb_start_date || "10th"} to {revenueSummary?.cb_end_date || "10th"}):{" "}
                  <strong className="text-destructive">
                    -${Number(form.chargeback_amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </p>
                {revenueSummary?.prior_negative_balance ? (
                  <p className="text-muted-foreground">
                    Prior Negative Carryover ({revenueSummary.prior_month_label}):{" "}
                    <strong className="text-destructive">
                      -${Number(revenueSummary.prior_negative_balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </p>
                ) : null}
                <p className="border-t border-border/40 pt-1 text-foreground font-medium">
                  Net Remaining:{" "}
                  <strong className="text-success">
                    ${Number(form.remaining || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                  {revenueSummary ? (
                    <span className="ml-1 text-[11px] text-muted-foreground/80 font-normal">
                      ({revenueSummary.sales_count} sales, {revenueSummary.chargebacks_count} chargebacks)
                    </span>
                  ) : null}
                </p>
              </div>

              <div className="rounded border border-primary/30 bg-primary/5 p-2.5 space-y-1">
                <p className="font-semibold text-primary text-[11px] uppercase tracking-wide">
                  Salary & Net Pay (PKR)
                </p>
                <p className="text-muted-foreground">
                  Commission ($100 USD = 1,000 PKR):{" "}
                  <strong className="text-primary text-sm font-semibold">
                    PKR {Number(form.commission || 0).toLocaleString()}
                  </strong>
                </p>
                <p className="text-muted-foreground">
                  Basic Salary:{" "}
                  <strong className="text-foreground">
                    PKR {Number(form.basic_salary || 0).toLocaleString()}
                  </strong>
                </p>
                <p className="border-t border-primary/20 pt-1 text-foreground font-medium">
                  Total Net Pay:{" "}
                  <strong className="text-base text-foreground font-bold">
                    PKR {Number(netPay).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Salary Breakdown */}
        <div className="space-y-4 pt-4 border-t border-border">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Salary Breakdown
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="basic_salary"
              label="Basic Salary"
              type="number"
              min="0"
              step="0.01"
              value={form.basic_salary}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, basic_salary: e.target.value }))
              }
              required
            />
            <Input
              id="allowances"
              label="Allowances"
              type="number"
              min="0"
              step="0.01"
              value={form.allowances}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, allowances: e.target.value }))
              }
              required
            />
            <div className="space-y-1">
              <Input
                id="bonus"
                label="Loan Deduction (This Month)"
                type="number"
                min="0"
                step="0.01"
                value={form.bonus}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bonus: e.target.value }))
                }
                required
              />
              {(totalLoanNum > 0 || paidLoanAfterThis > 0) && (
                <p className="text-[11px] text-muted-foreground">
                  Paid Loan: <strong className="text-foreground">{paidLoanAfterThis.toLocaleString()}</strong>
                  {totalLoanNum > 0 && (
                    <> · Remaining: <strong className="text-foreground">{remainingLoanAfterThis.toLocaleString()}</strong></>
                  )}
                </p>
              )}
            </div>
            <Input
              id="total_loan"
              label="Total Loan Taken (Tracker)"
              type="number"
              min="0"
              step="0.01"
              value={form.total_loan}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, total_loan: e.target.value }))
              }
            />
            <Input
              id="commission"
              label="Commission"
              type="number"
              min="0"
              step="0.01"
              value={form.commission}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, commission: e.target.value }))
              }
            />
            <Input
              id="advance"
              label="Advance (Deduction)"
              type="number"
              min="0"
              step="0.01"
              value={form.advance}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, advance: e.target.value }))
              }
            />
            <Input
              id="deductions"
              label="Other Deductions"
              type="number"
              min="0"
              step="0.01"
              value={form.deductions}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, deductions: e.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Manual Attendance Deductions (1 Late = {LATE_FINE_PKR} PKR · 1 Leave = Basic Salary ÷ 30)
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={handleFetchAttendance}
                disabled={
                  fetchingAttendance ||
                  !form.user_id ||
                  !form.period_start ||
                  !form.period_end
                }
              >
                <RefreshCw
                  className={cn("h-3 w-3", fetchingAttendance && "animate-spin")}
                />
                <span>
                  {fetchingAttendance ? "Fetching..." : "Fetch from Attendance"}
                </span>
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Input
                  id="late_attendance"
                  label="Late Attendance (Count)"
                  type="number"
                  min="0"
                  step="1"
                  value={form.late_attendance}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      late_attendance: e.target.value,
                    }))
                  }
                />
                <p className="text-xs text-destructive">
                  Fine: {calc.lateCount} × {LATE_FINE_PKR} ={" "}
                  <strong>{calc.lateFine.toLocaleString()} PKR</strong>
                </p>
              </div>
              <div className="space-y-1">
                <Input
                  id="leaves"
                  label="Leaves (Count)"
                  type="number"
                  min="0"
                  step="1"
                  value={form.leaves}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, leaves: e.target.value }))
                  }
                />
                <p className="text-xs text-destructive">
                  Deduction: {calc.leaveCount} ×{" "}
                  {calc.perLeaveAmount.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  ={" "}
                  <strong>
                    {calc.leaveDeduction.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    PKR
                  </strong>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bank Information */}
        <div className="space-y-4 pt-4 border-t border-border">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
            Payment Details
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="paid_through"
              label="Paid Through"
              options={[
                { value: "Bank", label: "Bank" },
                { value: "Cash", label: "Cash" },
                { value: "Cheque", label: "Cheque" },
              ]}
              value={form.paid_through}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  paid_through: e.target.value,
                  bank_account_no:
                    e.target.value === "Cash" ? "" : prev.bank_account_no,
                  bank_branch:
                    e.target.value === "Cash" ? "" : prev.bank_branch,
                }))
              }
            />
            {form.paid_through !== "Cash" ? (
              <Input
                id="bank_account_no"
                label={
                  form.paid_through === "Cheque"
                    ? "Cheque Number"
                    : "Account Number"
                }
                value={form.bank_account_no}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    bank_account_no: e.target.value,
                  }))
                }
              />
            ) : (
              <div className="space-y-1.5 text-left">
                <label className="text-sm font-medium text-foreground block text-left opacity-0 select-none">
                  Account Number
                </label>
                <div className="flex h-12 w-full items-center rounded-md border border-input bg-muted/30 px-3.5 text-sm text-muted-foreground sm:h-11">
                  Cash payment selected. Account details are not required.
                </div>
              </div>
            )}
          </div>
          {form.paid_through !== "Cash" && (
            <Input
              id="bank_branch"
              label={
                form.paid_through === "Cheque" ? "Cheque Bank" : "Bank Branch"
              }
              value={form.bank_branch}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, bank_branch: e.target.value }))
              }
            />
          )}
        </div>


        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-3">
              Salary Summary
            </p>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Total Earnings</p>
                <p className="font-semibold text-success">
                  {calc.totalEarnings.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Total Deductions
                </p>
                <p className="font-semibold text-destructive">
                  {calc.totalDeductions.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Adv {calc.advance.toLocaleString()} + Late {calc.lateFine.toLocaleString()} + Leaves {calc.leaveDeduction.toLocaleString()} + Loan {calc.loan.toLocaleString()}
                  {calc.otherDeductions > 0 ? ` + Other ${calc.otherDeductions.toLocaleString()}` : ""}
                </p>
              </div>
            </div>
          </div>
          <div className="border-t border-border pt-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase">
                Net Pay
              </p>
              <p
                className={`text-2xl font-bold ${netPay < 0 ? "text-destructive" : "text-foreground"}`}
              >
                {netPay.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div className="w-48">
              <Select
                id="status"
                label="Status"
                options={[
                  { value: "processed", label: "Processed" },
                  { value: "paid", label: "Paid" },
                ]}
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    status: e.target.value as PayslipStatus,
                  }))
                }
                required
              />
            </div>
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive font-medium">
            {error}
          </p>
        )}

        <DialogFooter className="sticky bottom-0 bg-background pt-2 border-t border-border -mx-1 px-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={loading || netPay < 0}
            className="min-w-[120px]"
          >
            {loading ? (
              <Spinner />
            ) : mode === "edit" ? (
              "Update Payslip"
            ) : (
              "Save Payslip"
            )}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
