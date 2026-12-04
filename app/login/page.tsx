'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';
import { DhakaClockPill } from '@/components/shell';
import { FlameOrb, PageTransition, TiltCard } from '@/components/three';
import { Badge, EmberLogo, GlowButton, Input, useToast } from '@/components/ui';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { isNativeApp } from '@/lib/capacitor';
import { createClient } from '@/lib/supabase/client';
import { cn, normalizePhoneE164 } from '@/lib/utils';

type AuthMode = 'login' | 'signup';

export default function LoginPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+880');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const navigateAfterAuth = async (userId: string, appMetadataRole?: string) => {
    const supabase = createClient();
    let resolvedRole =
      appMetadataRole === 'admin' || appMetadataRole === 'staff' ? appMetadataRole : null;

    if (!resolvedRole) {
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle();
      resolvedRole = profile?.role === 'admin' ? 'admin' : 'staff';
    }

    const runningStaffApp = isNativeApp() || isAndroidAppUserAgent(navigator.userAgent);
    const destRole = runningStaffApp ? 'staff' : resolvedRole;

    pushToast({
      title: 'Signed In · Welcome to EMBER',
      description:
        destRole === 'admin'
          ? 'Opening Admin Command Center (session stays active until Log Out).'
          : 'Opening your Staff Portal (session stays active until Log Out).',
      variant: 'success',
    });

    const params = new URLSearchParams(window.location.search);
    const nextParam = params.get('next');
    if (destRole === 'staff') {
      router.replace('/staff');
    } else if (nextParam === '/admin') {
      router.replace('/admin');
    } else if (nextParam === '/staff') {
      router.replace('/staff');
    } else {
      router.replace('/admin');
    }
    router.refresh();
  };

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg('Enter your registered email and password.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error || !data.user) {
        const message =
          error?.message ?? 'Invalid credentials or account not registered yet. Sign Up first.';
        setErrorMsg(message);
        pushToast({
          title: 'Sign in failed',
          description: message,
          variant: 'error',
        });
        return;
      }

      const appRole = (data.user.app_metadata as { role?: string } | undefined)?.role;
      await navigateAfterAuth(data.user.id, appRole);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const e164Phone = normalizePhoneE164(phone);

    if (cleanName.length < 2) {
      setErrorMsg('Enter your full name (at least 2 characters).');
      return;
    }
    if (!cleanEmail.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!/^\+\d{10,15}$/.test(e164Phone)) {
      setErrorMsg('Enter a valid phone number (e.g., +8801712441101 or 01712441101).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and Confirm Password do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          phone: e164Phone,
          password,
        }),
      });
      const payload = await res.json();

      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not create account.');
      }

      const supabase = createClient();

      if (payload.instantReady) {
        const { data: loginData, error: loginErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (loginErr || !loginData.user) {
          throw new Error(loginErr?.message ?? 'Account created; please sign in.');
        }
        await navigateAfterAuth(
          loginData.user.id,
          (loginData.user.app_metadata as { role?: string } | undefined)?.role,
        );
        return;
      }

      // Fallback client signup when SUPABASE_SERVICE_ROLE_KEY is not yet in .env.local
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            name: cleanName,
            phone: e164Phone,
          },
        },
      });

      if (signUpErr) {
        throw new Error(signUpErr.message);
      }

      if (signUpData.session && signUpData.user) {
        await navigateAfterAuth(
          signUpData.user.id,
          (signUpData.user.app_metadata as { role?: string } | undefined)?.role,
        );
        return;
      }

      setMode('login');
      setInfoMsg(
        'Account created! Check your email inbox to confirm (or turn off "Confirm email" in Supabase Auth -> Providers -> Email for instant signup), then Sign In.',
      );
      pushToast({
        title: 'Account created',
        description: 'Confirm your email or sign in once email confirmation is disabled.',
        variant: 'ember',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to register account.';
      setErrorMsg(message);
      pushToast({
        title: 'Sign up failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh text-[#FFF7F2]">
      <header className="border-b border-white/[0.06] bg-[#0A0706]/75 pt-[env(safe-area-inset-top,var(--safe-area-inset-top,0px))] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <EmberLogo size="sm" subtitle="Staff Attendance App" />
          <DhakaClockPill />
        </div>
      </header>

      <PageTransition>
        <main className="mx-auto grid max-w-5xl items-center gap-6 px-4 py-5 sm:gap-10 sm:px-6 sm:py-10 lg:grid-cols-[0.95fr_1.05fr] lg:py-16">
          {/* Left visual hero */}
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <Badge variant="ember" pulse icon={<Sparkles className="h-3 w-3" />}>
              EMBER Staff Access
            </Badge>
            <div className="my-2 hidden sm:my-4 sm:block">
              <FlameOrb mode={mode === 'signup' ? 'scanning' : 'idle'} size="md" />
            </div>
            <div className="my-2 sm:hidden">
              <FlameOrb mode={mode === 'signup' ? 'scanning' : 'idle'} size="sm" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FFF7F2] sm:text-4xl">
              {mode === 'login' ? 'Sign in to EMBER.' : 'Create your staff account.'}
            </h1>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#D7C7BF] sm:mt-2 sm:text-sm">
              Sign in once to check in, approve shift handovers, and manage swaps — stays logged in
              until you confirm Log Out.
            </p>
          </div>

          {/* Right auth card */}
          <TiltCard variant="elevated" animatedBorder>
            <div className="space-y-5">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0A0706]/70 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className={cn(
                    'flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all',
                    mode === 'login'
                      ? 'bg-gradient-to-r from-[#FF6A1A] to-[#E5231B] text-white shadow-[0_6px_18px_-4px_rgba(255,106,26,0.5)]'
                      : 'text-[#AD9B92] hover:text-[#FFF7F2]',
                  )}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className={cn(
                    'flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all',
                    mode === 'signup'
                      ? 'bg-gradient-to-r from-[#FF6A1A] to-[#E5231B] text-white shadow-[0_6px_18px_-4px_rgba(255,106,26,0.5)]'
                      : 'text-[#AD9B92] hover:text-[#FFF7F2]',
                  )}
                >
                  <UserPlus className="h-4 w-4" />
                  Sign Up
                </button>
              </div>

              {infoMsg && (
                <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
                  {infoMsg}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <Input
                    label="Account Email"
                    type="email"
                    autoComplete="email"
                    placeholder="rafi@ember.shop"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftIcon={<Mail className="h-4 w-4" />}
                    required
                  />

                  <div className="space-y-1.5">
                    <div className="relative">
                      <Input
                        label="Password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        leftIcon={<Lock className="h-4 w-4" />}
                        error={errorMsg || undefined}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-[34px] right-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#AD9B92] hover:text-[#FFF7F2]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {errorMsg && /invalid|credential|confirm/i.test(errorMsg) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                      <span>Account not created yet?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setErrorMsg('');
                        }}
                        className="cursor-pointer font-semibold text-[#FFB347] underline-offset-4 hover:underline"
                      >
                        Create Account via Sign Up →
                      </button>
                    </div>
                  )}

                  <GlowButton
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={loading}
                    leftIcon={<ShieldCheck className="h-4 w-4" />}
                  >
                    Sign In &amp; Stay Logged In
                  </GlowButton>
                </form>
              ) : (
                <form onSubmit={handleSignUp} className="space-y-3.5">
                  <Input
                    label="Full Name"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Tariq Ahmed"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    leftIcon={<User className="h-4 w-4" />}
                    required
                  />

                  <Input
                    label="Email Address"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftIcon={<Mail className="h-4 w-4" />}
                    required
                  />

                  <Input
                    label="Mobile Number (Asia/Dhaka)"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+8801712441104"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    leftIcon={<Phone className="h-4 w-4" />}
                    helperText="Supports 017... or +88017..."
                    required
                  />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="Password (6+ chars)"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Create password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      leftIcon={<Lock className="h-4 w-4" />}
                      required
                    />
                    <Input
                      label="Confirm Password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Repeat password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      leftIcon={<Lock className="h-4 w-4" />}
                      required
                    />
                  </div>

                  {errorMsg && <p className="text-xs font-medium text-[#FF6B6B]">{errorMsg}</p>}

                  <GlowButton
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={loading}
                    leftIcon={<UserPlus className="h-4 w-4" />}
                  >
                    Create Account &amp; Enter EMBER
                  </GlowButton>
                </form>
              )}

              <p className="text-center text-[11px] leading-relaxed text-[#AD9B92]">
                Authorized EMBER members only. New staff can register via{' '}
                <strong className="text-[#FFF7F2]">Sign Up</strong> above — your account remains
                logged in until you confirm Log Out.
              </p>
            </div>
          </TiltCard>
        </main>
      </PageTransition>
    </div>
  );
}
