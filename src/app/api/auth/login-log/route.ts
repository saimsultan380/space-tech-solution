import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { logLoginAttempt, recordFailedLogin } from "@/lib/actions/login-logs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      status?: "success" | "failed";
      email?: string;
    };

    if (body.status === "failed") {
      if (body.email) {
        await recordFailedLogin(body.email);
      }
      return NextResponse.json({ ok: true });
    }

    const user = await requireAuth();
    await logLoginAttempt({
      userId: user.id,
      status: "success",
      metadata: { method: "password" },
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
