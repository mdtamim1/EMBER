'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ScanFace,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';
import { FaceEnrollmentCapture } from '@/components/attendance/FaceEnrollmentCapture';
import { DhakaClockPill } from '@/components/shell';
import { FlameOrb, PageTransition, TiltCard } from '@/components/three';
import { Badge, EmberLogo, GlowButton, Input, useToast } from '@/components/ui';
import type { FaceAngleSample } from '@/features/attendance';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { isNativeApp } from '@/lib/capacitor';
import { createClient } from '@/lib/supabase/client';
import { cn, normalizePhoneE164 } from '@/lib/utils';

type AuthMode = 'login' | 'signup';
type SignUpStep = 'details' | 'face';

export default function LoginPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
  const [signupStep, setSignupStep] = useState<SignUpStep>('details');
  const [isStaffOnlyApp, setIsStaffOnlyApp] = useState(false);
  const [adminExists, setAdminExists] = useState(true);
  const [accountType, setAccountType] = useState<'staff' | 'admin'>('staff');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+880');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    let active = true;
    const staffApp = isNativeApp() || isAndroidAppUserAgent(navigator.userAgent);

    const checkBootstrapState = async () => {
      if (active) {
        setIsStaffOnlyApp(staffApp);
      }
      if (staffApp) return;
      try {
        const res = await fetch('/api/auth/signup', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const json = (await res.json()) as { adminExists?: boolean };
        if (json.adminExists === false) {
          setAdminExists(false);
          setAccountType('admin');
        }
      } catch {
        // Default safely to existing-admin behavior
      }
    };

    const timer = window.setTimeout(() => {
      void checkBootstrapState();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const navigateAfterAuth = useCallback(
    async (userId: string, appMetadataRole?: string) => {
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
        title: 'Signed In · Welcome to Oida Oiday',
        description:
          destRole === 'admin'
            ? 'Opening Admin Command Center.'
            : 'Ready for shop attendance (stays logged in until Log Out).',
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
    },
    [pushToast, router],
  );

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

  const executeSignUp = useCallback(
    async (faceSamples?: FaceAngleSample[], photoDataUrl?: string) => {
      const cleanName = name.trim();
      const cleanEmail = email.trim().toLowerCase();
      const e164Phone = normalizePhoneE164(phone);
      const chosenType = !isStaffOnlyApp && !adminExists ? accountType : 'staff';

      setErrorMsg('');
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
            accountType: chosenType,
            ...(faceSamples ? { faceSamples } : {}),
            ...(photoDataUrl ? { photoDataUrl } : {}),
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
            (loginData.user.app_metadata as { role?: string } | undefined)?.role ?? payload.role,
          );
          return;
        }

        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { name: cleanName, phone: e164Phone },
          },
        });

        if (signUpErr) throw new Error(signUpErr.message);

        if (signUpData.session && signUpData.user) {
          await navigateAfterAuth(
            signUpData.user.id,
            (signUpData.user.app_metadata as { role?: string } | undefined)?.role,
          );
          return;
        }

        setMode('login');
        setSignupStep('details');
        setInfoMsg('Account created! Confirm your email if prompted, then Sign In.');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to register account.';
        setErrorMsg(message);
        setSignupStep('details');
        pushToast({
          title: 'Sign up failed',
          description: message,
          variant: 'error',
        });
      } finally {
        setLoading(false);
      }
    },
    [
      accountType,
      adminExists,
      email,
      isStaffOnlyApp,
      name,
      navigateAfterAuth,
      password,
      phone,
      pushToast,
    ],
  );

  const handleSignUpDetailsSubmit = async (event: FormEvent) => {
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

    const chosenType = !isStaffOnlyApp && !adminExists ? accountType : 'staff';
    if (chosenType === 'admin') {
      await executeSignUp();
      return;
    }

    setSignupStep('face');
  };

  const canChooseOwnerBootstrap = !isStaffOnlyApp && !adminExists;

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
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <Badge variant="ember" pulse icon={<Sparkles className="h-3 w-3" />}>
              Oida Oiday Attendance Access
            </Badge>
            <div className="my-2 hidden sm:my-4 sm:block">
              <FlameOrb mode={mode === 'signup' ? 'scanning' : 'idle'} size="md" />
            </div>
            <div className="my-2 sm:hidden">
              <FlameOrb mode={mode === 'signup' ? 'scanning' : 'idle'} size="sm" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FFF7F2] sm:text-4xl">
              {mode === 'login'
                ? 'Sign in to Oida Oiday.'
                : signupStep === 'face'
                  ? 'Face Verification Setup.'
                  : 'Create your account.'}
            </h1>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#D7C7BF] sm:mt-2 sm:text-sm">
              {mode === 'signup'
                ? 'Complete your 5-angle face setup once during Sign Up — inside the app you go straight to Attendance.'
                : 'Sign in once for instant attendance check-in — stays signed in until you confirm Log Out.'}
            </p>
          </div>

          <TiltCard variant="elevated" animatedBorder>
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-[#0A0706]/70 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setSignupStep('details');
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
                    setSignupStep('details');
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
                    placeholder="you@email.com"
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
                      <span>New here?</span>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setSignupStep('details');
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
              ) : signupStep === 'details' ? (
                <form onSubmit={handleSignUpDetailsSubmit} className="space-y-3.5">
                  {canChooseOwnerBootstrap && (
                    <div className="space-y-1.5 rounded-2xl border border-[#FFB347]/35 bg-[#FF6A1A]/10 p-3">
                      <p className="text-xs font-semibold text-[#FFB347]">
                        Fresh Shop Setup · Select First Account Role
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setAccountType('admin')}
                          className={cn(
                            'flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition',
                            accountType === 'admin'
                              ? 'border-[#FFB347] bg-[#FF6A1A]/25 text-[#FFF7F2]'
                              : 'border-white/10 bg-[#0A0706]/50 text-[#AD9B92]',
                          )}
                        >
                          <Crown className="h-3.5 w-3.5 text-[#FFB347]" />
                          Shop Owner (Admin)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccountType('staff')}
                          className={cn(
                            'flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition',
                            accountType === 'staff'
                              ? 'border-[#FFB347] bg-[#FF6A1A]/25 text-[#FFF7F2]'
                              : 'border-white/10 bg-[#0A0706]/50 text-[#AD9B92]',
                          )}
                        >
                          <ScanFace className="h-3.5 w-3.5 text-[#FF6A1A]" />
                          Staff Member
                        </button>
                      </div>
                    </div>
                  )}

                  <Input
                    label="Full Name"
                    type="text"
                    autoComplete="name"
                    placeholder="Enter full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    leftIcon={<User className="h-4 w-4" />}
                    required
                  />

                  <Input
                    label="Email Address"
                    type="email"
                    autoComplete="email"
                    placeholder="you@email.com"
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
                    placeholder="+88017XXXXXXXX"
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
                    leftIcon={
                      canChooseOwnerBootstrap && accountType === 'admin' ? (
                        <Crown className="h-4 w-4" />
                      ) : (
                        <ScanFace className="h-4 w-4" />
                      )
                    }
                  >
                    {canChooseOwnerBootstrap && accountType === 'admin'
                      ? 'Create Shop Owner Account'
                      : 'Next: Setup Face Verification →'}
                  </GlowButton>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <Badge variant="on_duty" icon={<ScanFace className="h-3 w-3" />}>
                        Step 2 of 2 · Face Verification Setup
                      </Badge>
                      <p className="mt-1 text-xs text-[#D7C7BF]">
                        Complete 5 quick face angles to finish registration and unlock attendance.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setSignupStep('details')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-[#D7C7BF] hover:text-[#FFF7F2]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                  </div>

                  <FaceEnrollmentCapture
                    active={mode === 'signup' && signupStep === 'face'}
                    saving={loading}
                    savingLabel="Creating account & saving face setup..."
                    onComplete={(samples, previewPhoto) => {
                      void executeSignUp(samples, previewPhoto);
                    }}
                  />

                  {errorMsg && <p className="text-xs font-medium text-[#FF6B6B]">{errorMsg}</p>}
                </div>
              )}

              <p className="text-center text-[11px] leading-relaxed text-[#AD9B92]">
                Your session remains signed in on this device until you confirm Log Out.
              </p>
            </div>
          </TiltCard>
        </main>
      </PageTransition>
    </div>
  );
}
