export type UserRole = "super_admin" | "sales_agent" | "processor" | "merchant";

export type ChargeRequestStatus = "pending" | "viewed" | "charging" | "approved" | "declined";

export interface SaleChargeRequest {
  id: string;
  sale_id: string;
  agent_id: string;
  merchant_user_id: string | null;
  status: ChargeRequestStatus;
  viewed_at: string | null;
  charging_at: string | null;
  decided_at: string | null;
  decline_reason: string | null;
  remarks?: string | null;
  charge_first_name?: string | null;
  charge_last_name?: string | null;
  charge_amount?: number | null;
  charge_phone?: string | null;
  charge_email?: string | null;
  approved_card_number?: string | null;
  approved_card_exp?: string | null;
  approved_card_cvv?: string | null;
  approved_card_billing_address?: string | null;
  created_at: string;
  merchant_name?: string | null;
  charge_merchant_name?: string | null;
  agent_name?: string | null;
  company_name?: string | null;
  customer_name?: string | null;
  charged_amount?: number | null;
}

export type SaleType = "utility" | "insurance";
export type SaleSubtype = "new" | "bill" | "premium" | "cancellation";
export type SaleStatus = "pending" | "approved" | "rejected";
export type ChargebackStatus = "open" | "resolved" | "disputed";
export type ChargebackPriority = "high" | "medium" | "low";
export type LeaveStatus = "pending" | "approved" | "rejected";
export type PaymentMethod = "card" | "bank";
export type PayslipStatus = "processed" | "paid";
export type MarketingCampaignType = "call" | "digital" | "other";
export type MarketingEntryCampaign = "energy" | "insurance" | "telecom";
export type MarketingCampaignStatus = "active" | "paused" | "completed";
export type MarketingTransactionType = "allocation" | "deduction" | "adjustment";
export type ProcessingAccountStatus = "active" | "not_working" | "closed" | "reversal_issue" | "under_review";

export type ProcessingAccountType = "checkin" | "card";

/** One row from CSV/Excel import (before insert). */
export type ProcessingAccountImportPayload = {
  account_type: ProcessingAccountType | "";
  account_holder_name: string;
  routing_number: string;
  account_number: string;
  card_number: string;
  expiration_date: string;
  cvv: string;
  billing_address: string;
  status: ProcessingAccountStatus | "";
  notes: string;
};

export type EmploymentType = "full_time" | "part_time" | "contract" | "intern";
export type PaidThrough = "Bank" | "Cash" | "Cheque";

export type EmployeeCategory = "Permanent" | "Contract" | "Contractual" | "Intern";

export interface AppUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
  avatar_url?: string | null;
  preferred_currency?: string | null;
  allowed_modules?: string[] | null;
  department?: string | null;
  company_name?: string | null;
  education_degree?: string | null;
  joining_date?: string | null;
  employment_type?: EmploymentType | null;
  category?: EmployeeCategory | null;
  job_position?: string | null;
  father_name?: string | null;
  cnic?: string | null;
  address?: string | null;
  pay_days?: number | null;
  pay_rate?: number | null;
  gross_pay?: number | null;
  basic_salary?: number | null;
  paid_through?: PaidThrough | null;
  bank_account_no?: string | null;
  bank_branch?: string | null;
  /** Salary bank institution (from banks reference or custom). */
  bank_name?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  dob: string;
  ssn_encrypted: string;
  cnic: string;
  account_no: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerListItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  account_no: string;
  address: string;
  created_at: string;
  dob: string | null;
  created_by_user?: Pick<AppUser, "id" | "full_name"> | null;
  recent_note?: string | null;
  recent_note_created_at?: string | null;
}

export interface Sale {
  id: string;
  sale_type: SaleType;
  subtype: SaleSubtype;
  customer_id: string;
  agent_id: string;
  agent_name?: string | null;
  processor_id: string | null;
  company_name: string;
  /** Utility company service / account number on the bill (utility sales). */
  utility_company_service_number?: string | null;
  amount: number;
  discount: number;
  charged_amount: number;
  billed_month: string;
  next_billing_date: string;
  status: SaleStatus;
  sales_notes: string;
  processing_notes: string;
  created_at: string;
  updated_at: string;
  sale_date: string | null;
  customer_phone: string;
  customer_name: string;
  customer_email: string;
  service_address: string;
  account_holder_name: string;
  dob: string;
  ssn_encrypted: string;
  account_status: string;
  other_sale_data: string;
  sales_raw_data: string;
  policy_holder_name: string;
  vehicle_details: string;
  payment_method: string;
  merchant_name: string;
  charge_merchant_name?: string | null;
  charge_first_name?: string | null;
  charge_last_name?: string | null;
  charge_amount?: number | null;
  charge_phone?: string | null;
  charge_email?: string | null;
  card_last_four?: string | null;
  utility_company_phone?: string | null;
  payment_status_after_sale?: string | null;
  bill_payment_status?: string | null;
  charge_request?: SaleChargeRequest | null;
  expected_next_bill_date?: string | null;
  guest_pay_enabled?: boolean | null;
  guest_pay_link?: string | null;
  has_chargeback?: boolean;
  chargeback_id?: string | null;
  chargeback_status?: ChargebackStatus | null;
  chargeback_date?: string | null;
  chargeback_reason?: string | null;
  chargebacks?: Array<{ id: string; status: string | null; date: string | null; reason: string | null }>;
  is_duplicate?: boolean;
  duplicate_reason?: string | null;
  duplicate_count?: number;
  duplicate_group_id?: string | null;
  customer?: Customer;
  agent?: AppUser;
  processor?: AppUser;
}

export interface SaleAttachment {
  id: string;
  sale_id: string;
  file_name: string;
  file_path: string;
  file_url: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  sale_id: string;
  customer_id: string;
  method: PaymentMethod;
  amount: number;
  card_last_four: string | null;
  card_exp: string | null;
  card_cvv_encrypted: string | null;
  billing_address: string | null;
  merchant_name: string | null;
  bank_name: string | null;
  routing_number_encrypted: string | null;
  account_number_encrypted: string | null;
  account_holder_name: string | null;
  encrypted_details: string;
  created_at: string;
  sale?: Sale;
  customer?: Customer;
}

export interface Attendance {
  id: string;
  user_id: string;
  check_in: string;
  check_out: string | null;
  date: string;
  user?: AppUser;
}

export interface AttendanceSettings {
  id: number;
  shift_start_time: string;
  late_after_time: string;
  shift_end_time: string;
  checkout_latest_time: string;
  checkout_grace_minutes: number;
  allow_early_checkout: boolean;
  early_checkout_minutes: number;
  notify_after_minutes: number;
  auto_leave_after_minutes: number;
  auto_leave_enabled: boolean;
  auto_leave_type: string;
  created_at: string;
  updated_at: string;
}

export interface Chargeback {
  id: string;
  sale_id: string;
  assigned_to: string | null;
  date: string;
  reason: string;
  status: ChargebackStatus;
  priority: ChargebackPriority;
  created_at: string;
  sale?: Sale;
  assignee?: Pick<AppUser, "id" | "full_name"> | null;
}

export interface Leave {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  type: string;
  reason: string;
  status: LeaveStatus;
  approver_id: string | null;
  approver_notes: string | null;
  source: "manual" | "auto";
  created_at: string;
  updated_at: string;
  user?: AppUser;
  approver?: AppUser;
}

export interface Note {
  id: string;
  sale_id: string | null;
  customer_id: string | null;
  user_id: string;
  content: string;
  is_important: boolean;
  type?: string | null;
  created_at: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
  user?: AppUser;
}

export interface PersonalNote {
  id: string;
  user_id: string;
  title: string | null;
  content: string;
  color: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface Payslip {
  id: string;
  user_id: string;
  generated_by: string | null;
  period_start: string;
  period_end: string;
  pay_date: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  bonus: number;
  net_pay: number;
  currency: string;
  status: PayslipStatus;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
  employee_id_display?: string | null;
  joining_date?: string | null;
  category?: string | null;
  department?: string | null;
  job_position?: string | null;
  father_name?: string | null;
  pay_days?: number;
  cnic_no?: string | null;
  address?: string | null;
  pay_rate?: number;
  gross_pay?: number;
  monthly_revenue?: number;
  chargeback_amount?: number;
  remaining?: number;
  commission?: number;
  advance?: number;
  late_attendance?: number;
  leaves?: number;
  total_loan?: number;
  paid_loan?: number;
  remaining_loan?: number;
  paid_through?: string | null;
  bank_account_no?: string | null;
  bank_branch?: string | null;
  pdf_url?: string | null;
  user?: Pick<AppUser, "id" | "full_name" | "role" | "email" | "employee_id"> | null;
  generator?: Pick<AppUser, "id" | "full_name"> | null;
}

export interface MarketingCampaign {
  id: string;
  name: string;
  type: MarketingCampaignType;
  total_budget: number;
  start_date: string;
  end_date: string;
  assigned_to: string | null;
  status: MarketingCampaignStatus;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  assigned_user?: Pick<AppUser, "id" | "full_name" | "role" | "email"> | null;
}

export interface MarketingDailyCallLog {
  id: string;
  log_date: string;
  campaign_id: string;
  user_id: string;
  calls_made: number;
  cost_per_call: number;
  total_daily_cost: number;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  campaign?: Pick<MarketingCampaign, "id" | "name" | "type" | "status"> | null;
  user?: Pick<AppUser, "id" | "full_name" | "role" | "email"> | null;
}

export interface MarketingDailyCampaignBudget {
  id: string;
  budget_date: string;
  campaign_id: string;
  daily_budget_allocated: number;
  daily_spent_manual: number | null;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  campaign?: Pick<MarketingCampaign, "id" | "name" | "status"> | null;
}

export interface MarketingBudgetTransaction {
  id: string;
  transaction_date: string;
  type: MarketingTransactionType;
  campaign_id: string;
  amount: number;
  performed_by: string;
  note: string;
  created_at: string;
  campaign?: Pick<MarketingCampaign, "id" | "name"> | null;
  performer?: Pick<AppUser, "id" | "full_name" | "role" | "email"> | null;
}

export interface DashboardFilters {
  dateFrom: string;
  dateTo: string;
  employeeId: string;
  saleType: SaleType | "all";
}

export interface MarketingEntry {
  id: string;
  entry_date: string;
  campaign: MarketingEntryCampaign;
  budget_assigned: number;
  calls_landed: number;
  dropped_calls: number;
  sales_acquired: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  creator?: Pick<AppUser, "id" | "full_name"> | null;
}

export interface ProcessingAccount {
  id: string;
  account_type: ProcessingAccountType | null;
  account_holder_name: string;
  routing_number_encrypted: string;
  account_number_encrypted: string;
  card_number_encrypted: string | null;
  expiration_date: string | null;
  cvv_encrypted: string | null;
  billing_address: string;
  status: ProcessingAccountStatus | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  creator?: Pick<AppUser, "id" | "full_name"> | null;
}

// Supabase Realtime Payload Types
export interface RealtimePayload<T = Record<string, unknown>> {
  schema: string;
  table: string;
  commit_timestamp: string;
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: T;
  old: Partial<T>;
  errors: string[] | null;
}

export interface BroadcastPayload<T = Record<string, unknown>> {
  type: "broadcast";
  event: string;
  payload: T;
}

export interface PresencePayload {
  type: "presence";
  event: "sync" | "join" | "leave";
  payload: Record<string, unknown>;
}

// ============================================
// Office Hours Security & Login Logs Types
// ============================================

export type LoginLogStatus = "success" | "blocked_hours" | "blocked_inactive" | "failed" | "logout";

export interface LoginLog {
  id: string;
  user_id: string;
  login_at: string;
  status: LoginLogStatus;
  ip_address: string | null;
  user_agent: string | null;
  reason: string | null;
  metadata: Record<string, any>;
  created_at: string;
  user?: Pick<AppUser, "id" | "full_name" | "role" | "email">;
}

export interface TemporaryAccess {
  id: string;
  user_id: string;
  granted_by: string;
  valid_from: string;
  valid_until: string;
  reason: string | null;
  used: boolean;
  revoked: boolean;
  revoked_at: string | null;
  revoked_by: string | null;
  created_at: string;
  updated_at: string;
  user?: Pick<AppUser, "id" | "full_name" | "role">;
  granter?: Pick<AppUser, "id" | "full_name" | "role">;
}

export interface OfficeHoursSettings {
  dashboard_login_start_time: string;
  dashboard_login_end_time: string;
  enforce_office_hours: boolean;
}

export interface ServerTime {
  timestamp: string;
  iso: string;
  date: string;
  time: string;
  timezone: string;
}
