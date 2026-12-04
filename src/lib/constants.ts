import type { UserRole } from "@/lib/types";

/** Default table page size. Every list uses the same page length. */
export const DEFAULT_PAGE_SIZE = 24;

/** Business timezone for dates, times, and attendance. Pakistan Standard Time. */
export const APP_TIMEZONE = "Asia/Karachi";

export const DEFAULT_CURRENCY = "USD";

export const ROLES = {
  SUPER_ADMIN: "super_admin" as const,
  SALES_AGENT: "sales_agent" as const,
  PROCESSOR: "processor" as const,
  MERCHANT: "merchant" as const,
};

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  sales_agent: "Sales Agent",
  processor: "Processor",
  merchant: "Merchant",
};

/** Compact labels for inline hints (e.g. note author). */
export const ROLE_HINT_LABELS: Record<string, string> = {
  super_admin: "Admin",
  sales_agent: "Sales agent",
  processor: "Processor",
  merchant: "Merchant",
};

export const CHARGE_REQUEST_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "viewed", label: "Viewed" },
  { value: "charging", label: "Charging" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
] as const;

export const SALE_TYPES = [
  { value: "utility", label: "Utility" },
  { value: "insurance", label: "Insurance" },
];

export const SALE_SUBTYPES = [
  { value: "new", label: "New Sale" },
  { value: "bill", label: "Bill Sale" },
  { value: "premium", label: "Premium Sale" },
  { value: "cancellation", label: "Cancellation" },
];

export const SALE_SUBTYPE_FILTERS = [
  { value: "all", label: "All Subtypes" },
  { value: "new", label: "New Sale" },
  { value: "bill_premium", label: "Bill / Premium" },
  { value: "cancellation", label: "Cancellation" },
];

export const UTILITY_SUBTYPES = [
  { value: "new", label: "New Sale" },
  { value: "bill", label: "Bill Sale" },
  { value: "cancellation", label: "Cancellation" },
];

export const INSURANCE_SUBTYPES = [
  { value: "new", label: "New Sale" },
  { value: "premium", label: "Premium Sale" },
  { value: "cancellation", label: "Cancellation" },
];

export const ACCOUNT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
  { value: "suspended", label: "Suspended" },
];

export const SALE_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

export const CHARGEBACK_STATUSES = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "disputed", label: "Disputed" },
];

export const CHARGEBACK_PRIORITIES = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export const LEAVE_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

export const LEAVE_TYPES = [
  { value: "sick", label: "Sick Leave" },
  { value: "casual", label: "Casual Leave" },
  { value: "annual", label: "Annual Leave" },
  { value: "other", label: "Other" },
];

export const PAYMENT_METHODS = [
  { value: "card", label: "Credit/Debit Card" },
  { value: "bank", label: "Bank Transfer" },
];

export const PROCESSING_ACCOUNT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "not_working", label: "Not Working" },
  { value: "closed", label: "Closed" },
  { value: "reversal_issue", label: "Reversal Issue" },
  { value: "under_review", label: "Under Review" },
];

export const BILL_PAYMENT_STATUSES = [
  { value: "already_paid", label: "Already Paid" },
  { value: "reversed_paid_card", label: "Reversed got paid with card" },
  { value: "reversed_paid_check", label: "Reversed got paid with check" },
  { value: "bill_on_card", label: "Bill is on card" },
  { value: "bill_on_cash", label: "Bill is on cash" },
] as const;

export const CURRENCIES = [
  { value: "USD", label: "US Dollar (USD)" },
  { value: "PKR", label: "Pakistani Rupee (PKR)" },
  { value: "EUR", label: "Euro (EUR)" },
  { value: "GBP", label: "British Pound (GBP)" },
  { value: "AED", label: "UAE Dirham (AED)" },
  { value: "SAR", label: "Saudi Riyal (SAR)" },
  { value: "CAD", label: "Canadian Dollar (CAD)" },
  { value: "AUD", label: "Australian Dollar (AUD)" },
];

export const NAV_ITEMS = {
  super_admin: [
    { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/dashboard/chat", label: "Team Chat", icon: "MessageCircle" },
    { href: "/dashboard/personal-notepad", label: "Notepad", icon: "StickyNote" },
    { href: "/dashboard/users", label: "Users", icon: "Users" },
    { href: "/dashboard/call-logs-responses", label: "Call Logs Responses", icon: "Contact" },
    { href: "/dashboard/processing-accounts", label: "Processing Database", icon: "CreditCard" },
    { href: "/dashboard/sales", label: "Sales", icon: "TrendingUp" },
    // { href: "/dashboard/payments", label: "Payments", icon: "CreditCard" },
    { href: "/dashboard/marketing-budget", label: "Marketing Budget", icon: "Megaphone" },
    { href: "/dashboard/payslips", label: "Payslips", icon: "ReceiptText" },
    { href: "/dashboard/chargebacks", label: "Chargebacks", icon: "AlertTriangle" },
    { href: "/dashboard/attendance", label: "Attendance", icon: "Clock" },
    { href: "/dashboard/leaves", label: "Leaves", icon: "CalendarDays" },
    { href: "/dashboard/login-logs", label: "Login Logs", icon: "Activity" },
    { href: "/dashboard/reports", label: "Reports", icon: "BarChart3" },
    { href: "/dashboard/call-log", label: "Call Log", icon: "PhoneCall" },
    { href: "/dashboard/trash", label: "Recycle Bin", icon: "Trash2" },
    { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
  ],
  sales_agent: [
    { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/dashboard/sales-performance", label: "Reports", icon: "BarChart3" },
    { href: "/dashboard/call-log", label: "Call Log", icon: "PhoneCall" },
    { href: "/dashboard/chat", label: "Team Chat", icon: "MessageCircle" },
    { href: "/dashboard/personal-notepad", label: "Notepad", icon: "StickyNote" },
    { href: "/dashboard/call-logs-responses", label: "Call Logs Responses", icon: "Contact" },
    { href: "/dashboard/processing-accounts", label: "Processing Database", icon: "CreditCard" },
    { href: "/dashboard/sales", label: "My Sales", icon: "TrendingUp" },
    { href: "/dashboard/chargebacks", label: "Chargebacks", icon: "AlertTriangle" },
    { href: "/dashboard/payslips", label: "My Payslips", icon: "ReceiptText" },
    { href: "/dashboard/attendance", label: "Attendance", icon: "Clock" },
    { href: "/dashboard/leaves", label: "My Leaves", icon: "CalendarDays" },
    { href: "/dashboard/trash", label: "Recycle Bin", icon: "Trash2" },
    { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
  ],
  processor: [
    { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/dashboard/chat", label: "Team Chat", icon: "MessageCircle" },
    { href: "/dashboard/personal-notepad", label: "Notepad", icon: "StickyNote" },
    { href: "/dashboard/call-logs-responses", label: "Call Logs Responses", icon: "Contact" },
    { href: "/dashboard/processing-accounts", label: "Processing Database", icon: "CreditCard" },
    { href: "/dashboard/sales", label: "Sales Queue", icon: "TrendingUp" },
    { href: "/dashboard/payslips", label: "My Payslips", icon: "ReceiptText" },
    { href: "/dashboard/chargebacks", label: "Chargebacks", icon: "AlertTriangle" },
    { href: "/dashboard/attendance", label: "Attendance", icon: "Clock" },
    { href: "/dashboard/leaves", label: "Leaves", icon: "CalendarDays" },
    { href: "/dashboard/marketing-budget", label: "Marketing Budget", icon: "Megaphone" },
    { href: "/dashboard/trash", label: "Recycle Bin", icon: "Trash2" },
    { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
  ],
  merchant: [
    { href: "/dashboard/merchant-charges", label: "Dashboard", icon: "CreditCard" },
    { href: "/dashboard/chat", label: "Team Chat", icon: "MessageCircle" },
    { href: "/dashboard/personal-notepad", label: "Notepad", icon: "StickyNote" },
    { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
  ],
};

/** Sidebar toggles for a role: same hrefs/labels as `NAV_ITEMS[role]` (sidebar, Edit User, Settings). */
export function getSidebarModuleOptionsForRole(role: UserRole): { value: string; label: string }[] {
  return (NAV_ITEMS[role] || []).map((item) => ({ value: item.href, label: item.label }));
}


