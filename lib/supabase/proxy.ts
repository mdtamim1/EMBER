import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { getSupabasePublicConfig } from '@/lib/env';

const PROTECTED_PREFIXES = ['/staff', '/admin'];
const PERSISTENT_SESSION_MAX_AGE = 60 * 60 * 24 * 365;

function toPersistentProxyCookieOptions(value: string, options?: CookieOptions): CookieOptions {
  if (value === '' || options?.maxAge === 0) {
    return options ?? {};
  }
  return {
    path: '/',
    sameSite: 'lax',
    ...options,
    maxAge: Math.max(options?.maxAge ?? 0, PERSISTENT_SESSION_MAX_AGE),
  };
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const config = getSupabasePublicConfig();
  if (!config) {
    return supabaseResponse;
  }

  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, toPersistentProxyCookieOptions(value, options)),
        );
        Object.entries(headers).forEach(([key, value]) => supabaseResponse.headers.set(key, value));
      },
    },
  });

  const { data: claimsData } = await supabase.auth.getClaims();
  let userId = claimsData?.claims?.sub ?? null;
  let jwtRole = (claimsData?.claims?.app_metadata as { role?: string } | undefined)?.role;

  // Refresh JWT automatically using persistent refresh token cookie when 1h token expired
  if (!userId) {
    const { data: userData } = await supabase.auth.getUser();
    if (userData?.user) {
      userId = userData.user.id;
      jwtRole = (userData.user.app_metadata as { role?: string } | undefined)?.role;
    }
  }

  const pathname = request.nextUrl.pathname;
  const isAndroidApp = isAndroidAppUserAgent(request.headers.get('user-agent'));

  if (pathname === '/') {
    const destUrl = request.nextUrl.clone();
    destUrl.pathname = userId
      ? !isAndroidApp && jwtRole === 'admin'
        ? '/admin'
        : '/staff'
      : '/login';
    destUrl.search = '';
    return NextResponse.redirect(destUrl);
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !userId) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', isAndroidApp ? '/staff' : pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (userId && pathname === '/login' && !request.nextUrl.searchParams.has('error')) {
    const destUrl = request.nextUrl.clone();
    destUrl.pathname = !isAndroidApp && jwtRole === 'admin' ? '/admin' : '/staff';
    destUrl.search = '';
    return NextResponse.redirect(destUrl);
  }

  if (userId && pathname.startsWith('/admin')) {
    if (isAndroidApp || jwtRole !== 'admin') {
      const staffUrl = request.nextUrl.clone();
      staffUrl.pathname = '/staff';
      return NextResponse.redirect(staffUrl);
    }
  }

  return supabaseResponse;
}
