import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canAccessDashboard, getClientPublicIp, getOfficeHoursSettings, getServerTime } from "@/lib/actions/office-hours";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, LogOut, RefreshCw, AlertCircle } from "@/components/ui/icons";
import Link from "next/link";

export default async function BlockedHoursPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();

  // Get current user
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // If not authenticated, redirect to login
  if (!user) {
    redirect("/login");
  }

  // Get user data
  const { data: userData } = await supabase
    .from("users")
    .select("role, full_name, is_active")
    .eq("id", user.id)
    .single();

  // Super admin should never see this page
  if (userData?.role === "super_admin") {
    redirect("/dashboard");
  }

  const reason = params.reason || "hours";

  // If office hours have opened (or temporary access was granted), send user straight to dashboard
  if (reason !== "inactive") {
    const access = await canAccessDashboard(user.id, userData?.role || "sales_agent");
    if (access.allowed) {
      redirect("/dashboard");
    }
  }

  // Get office hours settings, server time, and current IP
  const [settings, serverTime, clientIp] = await Promise.all([
    getOfficeHoursSettings(),
    getServerTime(),
    getClientPublicIp(),
  ]);

  // Format time for display (12-hour format)
  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(":");
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 === 0 ? 12 : hour % 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  // Calculate when user can login again
  const getNextLoginTime = () => {
    const currentTime = serverTime.time;
    const startTime = settings.dashboard_login_start_time;
    const endTime = settings.dashboard_login_end_time;

    // If before start time, can login at start time today
    if (currentTime < startTime) {
      return `${formatTime(startTime)} today`;
    }

    // If after end time, can login at start time tomorrow
    return `${formatTime(startTime)} tomorrow`;
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-muted/30 to-background p-4">
      <Card className="w-full max-w-md border-2 shadow-lg">
        <CardContent className="pt-6">
          <div className="flex flex-col items-center text-center">
            {/* Icon */}
            <div className="mb-4 rounded-full bg-destructive/10 p-4">
              {reason === "inactive" ? (
                <AlertCircle className="h-12 w-12 text-destructive" />
              ) : (
                <Clock className="h-12 w-12 text-destructive" />
              )}
            </div>

            {/* Title */}
            <h1 className="mb-2 text-2xl font-bold">
              {reason === "inactive"
                ? "Account Inactive"
                : reason === "network"
                  ? "Outside Office Network"
                  : "Outside Office Hours"}
            </h1>

            {/* Message */}
            <p className="mb-6 text-muted-foreground">
              {reason === "inactive" ? (
                <>
                  Your account has been deactivated.
                  <br />
                  Please contact your administrator for assistance.
                </>
              ) : reason === "network" ? (
                <>
                  Dashboard access is restricted to your Office Wi-Fi / Network.
                  {clientIp ? (
                    <span className="mt-2 block font-mono text-xs">
                      Current IP: {clientIp}
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  You can only access the dashboard during office hours.
                </>
              )}
            </p>

            {/* Office Hours Info */}
            {reason === "hours" && (
              <div className="mb-6 w-full rounded-lg bg-muted p-4">
                <div className="mb-3 flex items-center justify-center gap-2 text-sm font-medium">
                  <Clock className="h-4 w-4" />
                  Office Hours
                </div>
                <div className="mb-3 text-lg font-semibold">
                  {formatTime(settings.dashboard_login_start_time)} -{" "}
                  {formatTime(settings.dashboard_login_end_time)}
                </div>
                <div className="text-xs text-muted-foreground">
                  Pakistan Standard Time (PKT)
                </div>
              </div>
            )}

            {/* Current Time */}
            <div className="mb-6 w-full rounded-lg border bg-card p-4">
              <div className="mb-1 text-sm text-muted-foreground">Current Time</div>
              <div className="text-xl font-bold">{formatTime(serverTime.time)}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {serverTime.date}
              </div>
            </div>

            {/* Next Login Time */}
            {reason !== "inactive" && (
              <div className="mb-6 text-center">
                <p className="text-sm text-muted-foreground">
                  You can login again at
                </p>
                <p className="mt-1 text-lg font-semibold text-primary">
                  {getNextLoginTime()}
                </p>
              </div>
            )}

            {/* Contact Info */}
            {reason !== "inactive" && (
              <div className="mb-6 rounded-md bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100">
                <p className="font-medium">Need urgent access?</p>
                <p className="text-xs">Contact your administrator for temporary access.</p>
              </div>
            )}

            {/* Actions */}
            <div className="flex w-full flex-col gap-2">
              <form action="/api/auth/signout" method="post" className="w-full">
                <Button
                  type="submit"
                  variant="outline"
                  className="w-full"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Logout
                </Button>
              </form>

              {reason !== "inactive" && (
                <Link href="/blocked-hours" className="w-full">
                  <Button variant="ghost" className="w-full">
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Refresh Page
                  </Button>
                </Link>
              )}
            </div>

            {/* Footer Info */}
            <p className="mt-6 text-xs text-muted-foreground">
              Logged in as: {userData?.full_name || user.email}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
