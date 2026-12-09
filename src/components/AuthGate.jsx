import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, Eye, EyeOff, HelpCircle, Package, Settings } from 'lucide-react';
import schemaSql from '../../supabase/schema.sql?raw';
import {
  clearSavedSupabaseConfig,
  getActiveSupabaseConfig,
  getRememberDevicePref,
  getRememberedLoginIdentifier,
  getSupabaseClient,
  isEnvSupabaseConfigured,
  normalizeIndianPhone,
  parseSupabaseCredentials,
  saveAndInitSupabaseConfig,
  setRememberDevicePref,
  setRememberedLoginIdentifier,
} from '../lib/supabaseClient.js';
import { dataService } from '../lib/dataService.js';

export function AuthGate({
  recoveryMode = false,
  onRecoveryComplete,
  onEnterLocalMode,
  onAuthSuccess,
  onOpenHelp,
}) {
  const activeConfig = getActiveSupabaseConfig();
  const [showSetup, setShowSetup] = useState(!activeConfig);
  const [authTab, setAuthTab] = useState('login'); // 'login' | 'signup'
  const [rememberDevice, setRememberDevice] = useState(() => getRememberDevicePref());
  const [loginIdentifier, setLoginIdentifier] = useState(() => getRememberedLoginIdentifier());
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [supaUrl, setSupaUrl] = useState(activeConfig?.url || '');
  const [supaKey, setSupaKey] = useState(activeConfig?.anonKey || '');
  const [copiedSql, setCopiedSql] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search || '');
    const errDesc =
      hashParams.get('error_description') ||
      searchParams.get('error_description') ||
      hashParams.get('error') ||
      searchParams.get('error');
    if (errDesc) {
      setError(errDesc.replace(/\+/g, ' '));
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
  }, []);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setError('Could not copy automatically — please copy from supabase/schema.sql.');
    }
  };

  const handleSaveSupabaseConfig = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const parsed = parseSupabaseCredentials(supaUrl, supaKey);
      saveAndInitSupabaseConfig(parsed);
      setShowSetup(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);
    setRememberDevicePref(rememberDevice);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Database not connected.');

      if (authTab === 'signup') {
        const cleanPhone = normalizeIndianPhone(phone);
        if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
          throw new Error('Please enter a valid 10-digit Indian mobile number.');
        }

        const cleanEmail = email.trim().toLowerCase();
        const alreadyPhoneTaken = await dataService.isPhoneRegistered(cleanPhone);
        if (alreadyPhoneTaken) {
          setAuthTab('login');
          setLoginIdentifier(cleanPhone);
          throw new Error(
            `Mobile number "${cleanPhone}" pehle se registered hai. Kripya login karein.`,
          );
        }

        const redirectOrigin =
          typeof window !== 'undefined' ? window.location.origin : undefined;
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            ...(redirectOrigin ? { emailRedirectTo: redirectOrigin } : {}),
            data: { store_name: storeName.trim(), phone: cleanPhone },
          },
        });
        if (signUpErr) {
          if (/database error saving new user/i.test(signUpErr.message || '')) {
            throw new Error(
              'Mobile number ya email pehle se registered hai. Please login karein.',
            );
          }
          throw signUpErr;
        }

        setRememberedLoginIdentifier(cleanPhone);
        if (data.user && data.session) {
          await dataService
            .upsertSellerProfile(data.user.id, {
              email: data.user.email,
              phone: cleanPhone,
              storeName: storeName.trim(),
            })
            .catch(() => {});
          onAuthSuccess?.(data.user);
        } else {
          setPendingVerifyEmail(cleanEmail);
          setInfoMsg(
            `Account created! Verify email "${cleanEmail}" (if enabled) and login with Email or ${cleanPhone}.`,
          );
          setLoginIdentifier(cleanPhone);
          setAuthTab('login');
        }
      } else {
        const resolvedEmail = await dataService.resolveLoginEmail(loginIdentifier);
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password,
        });
        if (signInErr) {
          if (/email not confirmed/i.test(signInErr.message || '')) {
            setPendingVerifyEmail(resolvedEmail);
          }
          throw signInErr;
        }
        setRememberedLoginIdentifier(loginIdentifier);
        if (data.user) {
          await dataService
            .upsertSellerProfile(data.user.id, {
              email: data.user.email,
              phone: data.user.user_metadata?.phone || '',
              storeName: data.user.user_metadata?.store_name || '',
            })
            .catch(() => {});
          onAuthSuccess?.(data.user);
        }
      }
    } catch (err) {
      const msg = err.message || 'Authentication failed';
      if (/invalid login credentials/i.test(msg)) {
        setError('Incorrect Email/Mobile or Password.');
      } else if (/already registered|already exists/i.test(msg)) {
        setAuthTab('login');
        setLoginIdentifier(email.trim());
        setError('Email already registered. Please login.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError('');
    setInfoMsg('');
    if (!loginIdentifier.trim()) {
      setError('Enter your Email or Mobile Number first.');
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Database not connected.');
      const resolvedEmail = await dataService.resolveLoginEmail(loginIdentifier);
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(resolvedEmail, {
        redirectTo: window.location.origin,
      });
      if (resetErr) throw resetErr;
      setInfoMsg(`Password reset link sent to ${resolvedEmail}`);
    } catch (err) {
      setError(err.message || 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerifyEmail) return;
    setError('');
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Database not connected.');
      const redirectOrigin =
        typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: pendingVerifyEmail,
        ...(redirectOrigin ? { options: { emailRedirectTo: redirectOrigin } } : {}),
      });
      if (resendErr) throw resendErr;
      setInfoMsg(`Verification link dubara "${pendingVerifyEmail}" par bhej diya gaya hai.`);
    } catch (err) {
      setError(err.message || 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRecoveredPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (password.length < 6) {
      setError('Password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Dono passwords match nahi kar rahe hain.');
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Database not connected.');
      const { data, error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) throw updErr;
      setPassword('');
      setConfirmPassword('');
      onRecoveryComplete?.(data?.user);
    } catch (err) {
      setError(err.message || 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-sage text-surface flex items-center justify-center mx-auto shadow-xs">
            <Package className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-ink tracking-tight">
            Meesho Seller System
          </h1>
          <p className="text-xs text-ink-subtle">
            Manage couriers, states, product photos &amp; print labels
          </p>
        </div>

        <div className="bg-surface border border-line rounded-2xl shadow-xs p-6">
          {recoveryMode ? (
            <form onSubmit={handleUpdateRecoveredPassword} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-ink">Set New Password</h2>
                <p className="text-xs text-ink-subtle mt-0.5">
                  Apne seller account ke liye naya password enter karein.
                </p>
              </div>
              <div>
                <label htmlFor="new-password" className="block text-xs font-medium text-ink-muted mb-1">
                  New Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                />
              </div>
              <div>
                <label htmlFor="confirm-password" className="block text-xs font-medium text-ink-muted mb-1">
                  Confirm Password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                />
              </div>
              {error && (
                <p className="text-xs font-medium text-rosewood-ink bg-rosewood-soft border border-rosewood-border rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-lg bg-sage text-surface text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
              >
                {busy ? 'Saving...' : 'Save New Password'}
              </button>
            </form>
          ) : showSetup ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Database className="w-4 h-4 text-sage" />
                  Connect Supabase
                </h2>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sage-ink hover:underline cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSql ? 'SQL Copied' : 'Copy SQL'}
                </button>
              </div>

              <form onSubmit={handleSaveSupabaseConfig} className="space-y-3">
                <div>
                  <label htmlFor="supa-url" className="block text-xs font-medium text-ink-muted mb-1">
                    Project URL
                  </label>
                  <input
                    id="supa-url"
                    type="url"
                    required
                    value={supaUrl}
                    onChange={(e) => setSupaUrl(e.target.value)}
                    placeholder="https://xxxxxxxxxxxx.supabase.co"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                  />
                </div>
                <div>
                  <label htmlFor="supa-key" className="block text-xs font-medium text-ink-muted mb-1">
                    Publishable / Anon Key
                  </label>
                  <textarea
                    id="supa-key"
                    rows={2}
                    required
                    value={supaKey}
                    onChange={(e) => setSupaKey(e.target.value)}
                    placeholder="sb_publishable_... or eyJ..."
                    className="w-full p-2.5 rounded-lg border border-line-strong bg-input-bg text-ink font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                  />
                </div>
                {error && (
                  <p className="text-xs font-medium text-rosewood-ink bg-rosewood-soft border border-rosewood-border px-3 py-2 rounded-lg">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-sage text-surface text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {busy ? 'Connecting...' : 'Save & Connect'}
                </button>
              </form>

              <div className="pt-3 border-t border-line flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={onEnterLocalMode}
                  className="font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Use Offline Mode
                </button>
                {activeConfig && (
                  <button
                    type="button"
                    onClick={() => setShowSetup(false)}
                    className="font-medium text-sage-ink hover:underline cursor-pointer"
                  >
                    Back to Login
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 bg-surface-alt p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    authTab === 'login' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Seller Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setError('');
                    setInfoMsg('');
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    authTab === 'signup' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {authTab === 'signup' ? (
                  <>
                    <div>
                      <label htmlFor="store-name" className="block text-xs font-medium text-ink-muted mb-1">
                        Store Name
                      </label>
                      <input
                        id="store-name"
                        type="text"
                        required
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder="e.g. Vakra Style"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-phone" className="block text-xs font-medium text-ink-muted mb-1">
                        Mobile Number
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-email" className="block text-xs font-medium text-ink-muted mb-1">
                        Email
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seller@store.com"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="login-identifier" className="block text-xs font-medium text-ink-muted mb-1">
                      Email or Mobile Number
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="9876543210 or seller@store.com"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-ink-muted">
                      Password
                    </label>
                    {authTab === 'login' && (
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        className="text-xs font-medium text-sage-ink hover:underline cursor-pointer"
                      >
                        Forgot?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="p-1.5 text-ink-subtle hover:text-ink absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label
                  htmlFor="remember-device"
                  className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer select-none"
                >
                  <input
                    id="remember-device"
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setRememberDevice(next);
                      setRememberDevicePref(next);
                    }}
                    className="rounded border-line-strong accent-sage cursor-pointer"
                  />
                  <span>Remember this device</span>
                </label>

                {infoMsg && (
                  <p className="text-xs font-medium text-moss-ink bg-moss-soft border border-moss-border rounded-lg px-3 py-2">
                    {infoMsg}
                  </p>
                )}

                {error && (
                  <p className="text-xs font-medium text-rosewood-ink bg-rosewood-soft border border-rosewood-border rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                {pendingVerifyEmail && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendVerification}
                    className="text-xs font-semibold text-sage-ink hover:underline cursor-pointer"
                  >
                    Resend verification email to {pendingVerifyEmail}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-lg bg-sage text-surface text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {busy
                    ? 'Please wait...'
                    : authTab === 'signup'
                      ? 'Create Account'
                      : 'Login'}
                </button>
              </form>

              <div className="pt-3 border-t border-line flex items-center justify-between text-xs text-ink-subtle">
                <button
                  type="button"
                  onClick={onEnterLocalMode}
                  className="hover:text-ink cursor-pointer"
                >
                  Offline Mode
                </button>
                <div className="flex items-center gap-3">
                  {onOpenHelp && (
                    <button
                      type="button"
                      onClick={onOpenHelp}
                      className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                    >
                      <HelpCircle className="w-3 h-3" />
                      Guide
                    </button>
                  )}
                  {!isEnvSupabaseConfigured() && (
                    <button
                      type="button"
                      onClick={() => {
                        clearSavedSupabaseConfig();
                        setSupaUrl('');
                        setSupaKey('');
                        setShowSetup(true);
                      }}
                      className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      Settings
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
