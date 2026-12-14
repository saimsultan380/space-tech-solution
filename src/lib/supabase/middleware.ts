import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/supabase";

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // Do not pass `{ request }` here. In Next.js 16 that copies every request
  // header onto the continue response and the app router resolves the page
  // as not-found. Session cookies are still written on the response below.
  let supabaseResponse = NextResponse.next();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next();
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getSession(): reads/refreshes the JWT from cookies. Only hits Auth API if the
  // access token is expired. getUser() would call Auth on every navigation (~200ms+).
  // App routes enforce profile + is_active via requireAuth() (session + users row).
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const pathname = request.nextUrl.pathname;
  const isAuthPage =
    pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname.startsWith("/reset-password");
  const isProtectedAppRoute =
    pathname.startsWith("/dashboard") || pathname.startsWith("/chat");

  if (!session && isProtectedAppRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Never redirect POST / Server Action requests on /login: after signInWithPassword
  // or verifyOtp sets session cookies in the browser, redirecting an in-flight POST
  // action to GET /dashboard stalls Next.js App Router's transition queue.
  const isServerAction =
    request.method !== "GET" || request.headers.has("next-action");

  if (session && pathname === "/login" && !isServerAction) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
