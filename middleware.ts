import { type NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

/**
 * Middleware to enforce authentication and basic access control
 * Runs on every request to protected routes
 * Office hours and detailed logging moved to dashboard pages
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
  const publicRoutes = ["/", "/login", "/blocked-hours", "/api", "/face-login"];
  if (publicRoutes.some((route) => pathname.startsWith(route)) && pathname !== "/dashboard") {
    return response;
  }

  // If not authenticated, redirect to login
  if (!user && pathname.startsWith("/dashboard")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // If authenticated and accessing dashboard, check basic user data
  if (user && pathname.startsWith("/dashboard")) {
    // Get user role from database
    const { data: userData } = await supabase
      .from("users")
      .select("role, is_active")
      .eq("id", user.id)
      .single();

    if (!userData) {
      // User not found in database, logout
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Check if user is active
    if (!userData.is_active) {
      // Redirect to blocked page
      if (pathname !== "/blocked-hours") {
        const blockedUrl = new URL("/blocked-hours", request.url);
        blockedUrl.searchParams.set("reason", "inactive");
        return NextResponse.redirect(blockedUrl);
      }
    }

    // Office hours check will be handled in dashboard layout/pages
    // This keeps middleware simple and Edge Runtime compatible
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
