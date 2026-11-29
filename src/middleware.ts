import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { isProtectedPath, roleCanAccessPath } from "@/lib/route-access";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const protectedPath = isProtectedPath(request.nextUrl.pathname);
  if (!url || !anonKey) {
    return protectedPath
      ? NextResponse.redirect(new URL("/login?error=configuration", request.url))
      : NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );

  if (protectedPath && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && protectedPath) {
    const { data: profileData, error } = await supabase.rpc("get_my_profile").maybeSingle();
    if (error) throw new Error(`Could not load account authorization: ${error.message}`);
    const profile = myProfileSchema.nullable().parse(profileData);
    if (!profile) return NextResponse.redirect(new URL("/login?error=profile", request.url));
    if (profile?.suspended_at) return NextResponse.redirect(new URL("/login?error=suspended", request.url));
    if (!roleCanAccessPath(request.nextUrl.pathname, profile.role)) {
      return NextResponse.redirect(new URL("/dashboard?error=forbidden", request.url));
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/facilitator/:path*", "/paths/:path*"],
};
