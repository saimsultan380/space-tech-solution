"use client";

import { useState, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { TableLoadingOverlay } from "@/components/ui/table-loading-overlay";
import { TableDataExport } from "@/components/ui/table-data-export";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { Activity, Users, Clock, Shield, ListFilter, AlertTriangle } from "@/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DateField } from "@/components/ui/date-field";
import type { LoginLog } from "@/lib/types";

interface LoginLogsClientProps {
  logsResponse: {
    data: LoginLog[];
    count: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  stats: {
    todayLogins: number;
    loginGrowth: number;
    blockedAttempts: number;
    blockedGrowth: number;
    afterHoursToday?: number;
    uniqueUsers: number;
    peakHour: string;
    avgLoginsPerDay: number;
  };
  users: Array<{ id: string; full_name: string; role: string }>;
}

export function LoginLogsClient({ logsResponse, stats, users }: LoginLogsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  const { data: logs, count, page: currentPage, pageSize, totalPages } = logsResponse;

  const roleFilter = searchParams.get("role") || "all";
  const userFilter = searchParams.get("user_id") || "all";
  const statusFilter = searchParams.get("status") || "all";
  const flagFilter = searchParams.get("flag") || "all";
  const startDate = searchParams.get("start_date") || "";
  const endDate = searchParams.get("end_date") || "";

  const updateFilters = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === "all" || value === "") {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    });
    if (!Object.prototype.hasOwnProperty.call(updates, "page")) {
      params.delete("page");
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const clearFilters = () => {
    startTransition(() => {
      router.push(pathname);
    });
  };

  const formatDateRange = () => {
    if (!startDate && !endDate) return "";
    if (startDate && endDate) {
      if (startDate === endDate) {
        return formatDate(startDate);
      }
      return `${formatDate(startDate)} - ${formatDate(endDate)}`;
    }
    if (startDate) return `From ${formatDate(startDate)}`;
    if (endDate) return `To ${formatDate(endDate)}`;
    return "";
  };

  const getStatusVariant = (status: string): "success" | "destructive" | "secondary" | "warning" => {
    switch (status) {
      case "success":
        return "success";
      case "blocked_hours":
      case "blocked_inactive":
      case "failed":
        return "destructive";
      case "logout":
        return "secondary";
      default:
        return "secondary";
    }
  };

  const getStatusLabel = (status: string): string => {
    switch (status) {
      case "success":
        return "Success";
      case "blocked_hours":
        return "Blocked (Hours)";
      case "blocked_inactive":
        return "Blocked (Inactive)";
      case "failed":
        return "Failed";
      case "logout":
        return "Logout";
      default:
        return status;
    }
  };

  const isAfterHoursLog = (log: LoginLog): boolean =>
    log.metadata?.after_hours === true || log.status === "blocked_hours";

  const hasActiveFilters = roleFilter !== "all" || userFilter !== "all" || statusFilter !== "all" || flagFilter !== "all" || startDate || endDate;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Login Logs</h1>
          <p className="text-muted-foreground">Track dashboard access and login attempts</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Today's Logins</p>
                <p className="text-2xl font-bold">{stats.todayLogins}</p>
                <p className={`text-xs ${stats.loginGrowth >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {stats.loginGrowth >= 0 ? "↑" : "↓"} {Math.abs(stats.loginGrowth)}% from yesterday
                </p>
              </div>
              <Activity className="h-8 w-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Blocked Attempts</p>
                <p className="text-2xl font-bold">{stats.blockedAttempts}</p>
                <p className={`text-xs ${stats.blockedGrowth <= 0 ? "text-green-600" : "text-red-600"}`}>
                  {stats.blockedGrowth <= 0 ? "↓" : "↑"} {Math.abs(stats.blockedGrowth)}% from yesterday
                </p>
              </div>
              <Shield className="h-8 w-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={
            (stats.afterHoursToday ?? 0) > 0
              ? "border-amber-500/50 bg-amber-500/5"
              : undefined
          }
        >
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">After-Hours Today</p>
                <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                  {stats.afterHoursToday ?? 0}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    updateFilters({ flag: flagFilter === "after_hours" ? "all" : "after_hours", page: 1 })
                  }
                  className="text-xs text-primary hover:underline"
                >
                  {flagFilter === "after_hours" ? "Showing after-hours" : "Filter unusual"}
                </button>
              </div>
              <AlertTriangle className="h-8 w-8 text-amber-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Unique Users</p>
                <p className="text-2xl font-bold">{stats.uniqueUsers}</p>
                <p className="text-xs text-muted-foreground">Logged in today</p>
              </div>
              <Users className="h-8 w-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Peak Hour</p>
                <p className="text-2xl font-bold">{stats.peakHour}</p>
                <p className="text-xs text-muted-foreground">Avg {stats.avgLoginsPerDay}/day</p>
              </div>
              <Clock className="h-8 w-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap sm:gap-4">
            {/* Date Range Filter */}
            <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-[280px] justify-start text-left font-normal"
                >
                  <Clock className="mr-2 h-4 w-4" />
                  {formatDateRange() || "Select date range"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-4" align="start">
                <div className="space-y-3">
                  <div className="text-sm font-medium">Select Date Range</div>
                  <div className="space-y-2">
                    <DateField
                      label="From Date"
                      value={startDate}
                      onChange={(value) => updateFilters({ start_date: value || undefined })}
                      className="h-10"
                    />
                    <DateField
                      label="To Date"
                      value={endDate}
                      onChange={(value) => updateFilters({ end_date: value || undefined })}
                      min={startDate}
                      className="h-10"
                    />
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (startDate || endDate) {
                          setIsDatePickerOpen(false);
                        }
                      }}
                      disabled={!startDate && !endDate}
                    >
                      Apply
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        updateFilters({ start_date: undefined, end_date: undefined });
                        setIsDatePickerOpen(false);
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            {/* Role Filter */}
            <Select
              containerClassName="w-fit"
              className="h-10 w-auto"
              options={[
                { value: "all", label: "All Roles" },
                { value: "super_admin", label: "Super Admin" },
                { value: "sales_agent", label: "Sales Agent" },
                { value: "processor", label: "Processor" },
              ]}
              value={roleFilter}
              onChange={(e) => updateFilters({ role: e.target.value, page: 1 })}
            />

            {/* User Filter */}
            <Select
              containerClassName="w-fit"
              className="h-10 w-auto"
              options={[
                { value: "all", label: "All Users" },
                ...users.map((u) => ({ value: u.id, label: u.full_name })),
              ]}
              value={userFilter}
              onChange={(e) => updateFilters({ user_id: e.target.value, page: 1 })}
            />

            {/* Status Filter */}
            <Select
              containerClassName="w-fit"
              className="h-10 w-auto"
              options={[
                { value: "all", label: "All Status" },
                { value: "success", label: "Success" },
                { value: "blocked_hours", label: "Blocked (Hours)" },
                { value: "blocked_inactive", label: "Blocked (Inactive)" },
                { value: "failed", label: "Failed" },
                { value: "logout", label: "Logout" },
              ]}
              value={statusFilter}
              onChange={(e) => updateFilters({ status: e.target.value, page: 1 })}
            />

            <Button
              type="button"
              variant={flagFilter === "after_hours" ? "default" : "outline"}
              size="sm"
              onClick={() =>
                updateFilters({ flag: flagFilter === "after_hours" ? "all" : "after_hours", page: 1 })
              }
              className="h-10"
            >
              <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
              After-Hours Only
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-10"
              >
                <ListFilter className="mr-1.5 h-3.5 w-3.5" />
                Clear Filters
              </Button>
            )}

            <div className="ml-auto flex items-center gap-3">
              <span className="text-sm text-muted-foreground">
                {count} record{count !== 1 ? "s" : ""}
              </span>
              <TableDataExport
                filenameBase="login-logs"
                headers={["Date & Time (PKT)", "User", "Role", "Status", "Timing", "Method", "IP Address", "Reason"]}
                rows={logs.map((log) => [
                  formatDateTime(log.login_at),
                  log.user?.full_name || "Unknown",
                  ROLE_LABELS[log.user?.role || ""] || "N/A",
                  getStatusLabel(log.status),
                  isAfterHoursLog(log) ? "After Hours" : "Office Hours",
                  String(log.metadata?.method || "password"),
                  log.ip_address || "-",
                  log.reason || "-",
                ])}
                disabled={logs.length === 0}
                className="shrink-0"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="relative">
          <TableLoadingOverlay isLoading={isPending} />
          {logs.length === 0 ? (
            <EmptyState
              title="No login logs found"
              description="Login attempts will appear here"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date & Time (PKT)</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Timing / Method</TableHead>
                  <TableHead>IP Address</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => {
                  const afterHours = isAfterHoursLog(log);
                  const nonAdminUnusual = afterHours && log.user?.role !== "super_admin";
                  return (
                    <TableRow
                      key={log.id}
                      className={
                        nonAdminUnusual
                          ? "bg-amber-500/10 hover:bg-amber-500/15 border-l-4 border-l-amber-500"
                          : undefined
                      }
                    >
                      <TableCell className="whitespace-nowrap font-medium">
                        {formatDateTime(log.login_at)}
                      </TableCell>
                      <TableCell className="font-medium">{log.user?.full_name || "Unknown"}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="whitespace-nowrap">
                          {ROLE_LABELS[log.user?.role || ""] || "N/A"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(log.status)} className="whitespace-nowrap">
                          {getStatusLabel(log.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {afterHours ? (
                            <Badge variant="warning" className="gap-1 whitespace-nowrap">
                              <AlertTriangle className="h-3 w-3" />
                              After Hours
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="whitespace-nowrap">
                              Office Hours
                            </Badge>
                          )}
                          {log.metadata?.method && (
                            <Badge variant="secondary" className="whitespace-nowrap capitalize">
                              {String(log.metadata.method).replace("_", " ")}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {log.ip_address || "-"}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-sm text-muted-foreground">
                        {log.reason || "-"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={(p) => updateFilters({ page: p })}
            totalItems={count}
            pageSize={pageSize}
          />
        </CardContent>
      </Card>
    </div>
  );
}
