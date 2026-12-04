import { type NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { canAccessDashboard, getServerTime } from "@/lib/actions/office-hours";
import { logLoginAttempt } from "@/lib/actions/login-logs";

/**
 * Middleware to enforce office hours for dashboard access
 * Runs on every request to protected routes
 * Uses server-side time validation - cannot be bypassed by client
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value,
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value,
            ...options,
          });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({
            name,
            value: "",
            ...options,
          });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({
            name,
            value: "",
            ...options,
          });
        },
      },
    }
  );

  // Get user session
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Public routes - allow without authentication
  const publicRoutes = ["/", "/login", "/blocked-hours", "/api"];
  if (publicRoutes.some((route) => pathname.startsWith(route)) && pathname !== "/dashboard") {
    return response;
  }

  // If not authenticated, redirect to login
  if (!user && pathname.startsWith("/dashboard")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // If authenticated and accessing dashboard, check office hours
  if (user && pathname.startsWith("/dashboard")) {
    // Get user role from database
    const { data: userData } = await supabase
      .from("users")
      .select("role, full_name, is_active")
      .eq("id", user.id)
      .single();

    if (!userData) {
      // User not found in database, logout
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Check if user is active
    if (!userData.is_active) {
      // Log blocked attempt
      await logLoginAttempt({
        userId: user.id,
        status: "blocked_inactive",
        ipAddress: request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || null,
        userAgent: request.headers.get("user-agent") || null,
        reason: "User account is inactive",
      });

      // Redirect to blocked page
      if (pathname !== "/blocked-hours") {
        const blockedUrl = new URL("/blocked-hours", request.url);
        blockedUrl.searchParams.set("reason", "inactive");
        return NextResponse.redirect(blockedUrl);
      }
    }

    // Check office hours (skip for super_admin)
    if (userData.role !== "super_admin") {
      try {
        const accessCheck = await canAccessDashboard(user.id, userData.role);

        if (!accessCheck.allowed) {
          // Log blocked attempt
          await logLoginAttempt({
            userId: user.id,
            status: "blocked_hours",
            ipAddress: request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || null,
            userAgent: request.headers.get("user-agent") || null,
            reason: accessCheck.reason || "Outside office hours",
          });

          // Redirect to blocked page
          if (pathname !== "/blocked-hours") {
            const blockedUrl = new URL("/blocked-hours", request.url);
            blockedUrl.searchParams.set("reason", "hours");
            return NextResponse.redirect(blockedUrl);
          }
        } else {
          // Access allowed - log success (but not on every request, only on login)
          // We'll log this from the login page or dashboard page instead
          // to avoid too many log entries
        }
      } catch (error) {
        console.error("Error checking office hours:", error);
        // On error, allow access (fail open)
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
