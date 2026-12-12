import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { useAuth, type OtpChallengeResponse } from '../context/AuthContext';
import { GoogleLogoMark } from './HandDrawnArt';

type AuthTab = 'google' | 'credentials' | 'otp' | 'github';

function GitHubMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.02c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.49 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z" />
    </svg>
  );
}

export function AuthModal() {
  const {
    authModalOpen,
    closeAuthModal,
    signInWithGoogle,
    signInWithGitHub,
    registerWithCredentials,
    loginWithCredentials,
    sendOtp,
    verifyOtp,
    authError,
    clearAuthError,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>('google');
  const [credMode, setCredMode] = useState<'login' | 'signup'>('login');

  const [requireGoogleOtp, setRequireGoogleOtp] = useState(false);
  const [requireGithubOtp, setRequireGithubOtp] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [requireCredOtp, setRequireCredOtp] = useState(false);

  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpName, setOtpName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [activeChallenge, setActiveChallenge] = useState<OtpChallengeResponse | null>(null);

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, busy, closeAuthModal]);

  useEffect(() => {
    if (!authModalOpen) {
      setLocalError(null);
      setSuccessMsg(null);
    }
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const resetMessages = () => {
    setLocalError(null);
    setSuccessMsg(null);
    clearAuthError();
  };

  const handleGoogleContinue = async () => {
    resetMessages();
    setBusy(true);
    try {
      const ok = await signInWithGoogle();
      if (!ok) return;
      if (requireGoogleOtp) {
        setTab('otp');
        setSuccessMsg('Google login succeeded! Enter your mobile number or email below to complete optional 6-digit OTP verification.');
      } else {
        closeAuthModal();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGitHubContinue = async () => {
    resetMessages();
    setBusy(true);
    try {
      const ok = await signInWithGitHub();
      if (!ok) return;
      if (requireGithubOtp) {
        setTab('otp');
        setSuccessMsg('GitHub login succeeded! Enter your mobile number or email below to complete optional 6-digit OTP verification.');
      } else {
        closeAuthModal();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      if (credMode === 'signup') {
        const result = await registerWithCredentials({
          name,
          email,
          phone: phone.trim() || undefined,
          password,
          requireOtp: requireCredOtp,
        });
        if (result.requiresOtp && result.challenge) {
          setActiveChallenge(result.challenge);
          setOtpIdentifier(result.challenge.identifier);
          setOtpCode('');
          setTab('otp');
          setSuccessMsg('Account created! Enter the 6-digit OTP below to finish verifying.');
        } else {
          closeAuthModal();
        }
      } else {
        const result = await loginWithCredentials({
          email,
          password,
          requireOtp: requireCredOtp,
        });
        if (result.requiresOtp && result.challenge) {
          setActiveChallenge(result.challenge);
          setOtpIdentifier(result.challenge.identifier);
          setOtpCode('');
          setTab('otp');
          setSuccessMsg('Password verified! Enter the 6-digit OTP below to finish signing in.');
        } else {
          closeAuthModal();
        }
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const challenge = await sendOtp({
        identifier: otpIdentifier,
        purpose: 'LOGIN',
        name: otpName.trim() || undefined,
      });
      setActiveChallenge(challenge);
      setOtpCode('');
      setSuccessMsg(
        challenge.deliveryMode === 'live'
          ? `6-digit OTP sent to ${challenge.identifier}.`
          : `6-digit OTP generated for ${challenge.identifier}.`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      await verifyOtp({
        identifier: activeChallenge?.identifier || otpIdentifier,
        code: otpCode.trim(),
        name: otpName.trim() || name.trim() || undefined,
      });
      setActiveChallenge(null);
      setOtpCode('');
      closeAuthModal();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#161110]/70 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Login or Sign Up to Maison de Petals"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) closeAuthModal();
      }}
    >
      <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl text-[#4A3731] dark:text-[#F9F2EC]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#8B6D62] dark:text-[#D6B8AA]">
              Safe Sign In · Google · Password · OTP · GitHub
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
              Welcome to Maison de Petals
            </h2>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close login window"
            className="p-2 rounded-full text-[#786259] dark:text-[#C9B7AE] hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Mobile-Safe Provider Tabs */}
        <div className="px-5 sm:px-6 pt-4">
          <div className="grid grid-cols-4 gap-1 p-1 bg-[#F4ECE4] dark:bg-[#2B221E] rounded-xl border border-[#E8DDD3] dark:border-[#3D312C]">
            {(
              [
                { id: 'google' as const, label: 'Google', icon: ShieldCheck },
                { id: 'credentials' as const, label: 'Password', icon: Lock },
                { id: 'otp' as const, label: 'OTP', icon: Smartphone },
                { id: 'github' as const, label: 'GitHub', icon: null },
              ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    resetMessages();
                  }}
                  className={`inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors cursor-pointer min-w-0 ${
                    tab === item.id
                      ? 'bg-[#FFFDFB] dark:bg-[#8B6D62] text-[#4A3731] dark:text-white shadow-xs'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  {Icon ? (
                    <Icon className="w-3.5 h-3.5 shrink-0 hidden xs:inline sm:inline" />
                  ) : (
                    <GitHubMark className="w-3.5 h-3.5 shrink-0 hidden xs:inline sm:inline" />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {(localError || authError) && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3.5 py-2.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p>{localError || authError}</p>
                <button
                  type="button"
                  onClick={resetMessages}
                  aria-label="Dismiss sign-in error"
                  className="p-0.5 rounded hover:bg-rose-100 dark:hover:bg-rose-900/40 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {(localError || authError || '').includes('Authorized domains') && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const host =
                        typeof window !== 'undefined' ? window.location.hostname : '';
                      if (host && navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(host);
                        setCopiedHost(true);
                        window.setTimeout(() => setCopiedHost(false), 2500);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-rose-200 dark:border-rose-800 font-semibold hover:bg-rose-100/60 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedHost
                      ? 'Domain Copied!'
                      : `Copy ${typeof window !== 'undefined' ? window.location.hostname : 'domain'}`}
                  </button>
                  <a
                    href="https://console.firebase.google.com/project/gen-lang-client-0895712768/authentication/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#8B6D62] text-white font-semibold hover:bg-[#73584E]"
                  >
                    Open Firebase Authorized Domains
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* TAB 1: GOOGLE LOGIN */}
          {tab === 'google' && (
            <div className="space-y-4">
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                Sign in with your Google account in 1 tap to sync your saved orders, delivery updates,
                and invoices across devices.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleContinue()}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 shadow-xs cursor-pointer transition-colors"
              >
                <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                  <GoogleLogoMark className="w-3.5 h-3.5" />
                </span>
                {busy ? 'Opening Google…' : 'Continue with Google'}
              </button>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGoogleOtp}
                  onChange={(e) => setRequireGoogleOtp(e.target.checked)}
                  className="mt-0.5 accent-[#8B6D62]"
                />
                <span>
                  <strong className="text-[#4A3731] dark:text-white block">
                    Optional: Add 6-digit OTP step for secure access
                  </strong>
                  <span className="text-[#786259] dark:text-[#C9B7AE]">
                    Recommended for extra account security; leave unchecked for instant login.
                  </span>
                </span>
              </label>

              <div className="pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between text-xs text-[#786259] dark:text-[#C9B7AE]">
                <span>Prefer email &amp; password?</span>
                <button
                  type="button"
                  onClick={() => {
                    setTab('credentials');
                    resetMessages();
                  }}
                  className="font-semibold text-[#8B6D62] dark:text-[#D6B8AA] hover:underline cursor-pointer"
                >
                  Use Password →
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: EMAIL & PASSWORD CREDENTIALS */}
          {tab === 'credentials' && (
            <form onSubmit={handleCredentialsSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {credMode === 'login' ? 'Sign In with Email & Password' : 'Create a New Account'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCredMode((m) => (m === 'login' ? 'signup' : 'login'));
                    resetMessages();
                  }}
                  className="text-[#8B6D62] dark:text-[#D6B8AA] font-semibold hover:underline cursor-pointer"
                >
                  {credMode === 'login' ? 'Create Account' : 'Have an account? Sign In'}
                </button>
              </div>

              {credMode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="cred-name" className="block text-xs font-medium mb-1">
                      Full Name
                    </label>
                    <input
                      id="cred-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Ananya Deshmukh"
                      className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cred-phone" className="block text-xs font-medium mb-1">
                      10-Digit Mobile Number (Optional)
                    </label>
                    <input
                      id="cred-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="cred-email" className="block text-xs font-medium mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cred-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cred-password" className="block text-xs font-medium mb-1">
                  Password (minimum 8 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cred-password"
                    type="password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#786259] dark:text-[#C9B7AE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireCredOtp}
                  onChange={(e) => setRequireCredOtp(e.target.checked)}
                  className="accent-[#8B6D62]"
                />
                Optional: Require 6-digit OTP for extra secure access
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer transition-colors"
              >
                {busy
                  ? 'Please wait…'
                  : credMode === 'signup'
                  ? requireCredOtp
                    ? 'Create Account & Send OTP'
                    : 'Create Account'
                  : 'Sign In'}
              </button>
            </form>
          )}

          {/* TAB 3: PHONE OR EMAIL 6-DIGIT OTP */}
          {tab === 'otp' && (
            <div className="space-y-4">
              {!activeChallenge ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                    Use a one-time 6-digit code when you want passwordless or extra-verified access.
                  </p>
                  <div>
                    <label
                      htmlFor="otp-identifier"
                      className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      10-Digit Mobile Number or Email
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-identifier"
                        type="text"
                        required
                        value={otpIdentifier}
                        onChange={(e) => setOtpIdentifier(e.target.value)}
                        placeholder="e.g. 9876543210 or ananya@gmail.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="otp-name"
                      className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      Your Name (Optional)
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-name"
                        type="text"
                        value={otpName}
                        onChange={(e) => setOtpName(e.target.value)}
                        placeholder="e.g. Meena Sharma"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    {busy ? 'Sending 6-Digit OTP…' : 'Send 6-Digit OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#DFCFC3] dark:border-[#493A34] rounded-xl p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      OTP Sent to <span className="font-mono">{activeChallenge.identifier}</span>
                    </p>
                    <p className="text-[#786259] dark:text-[#C9B7AE]">
                      Valid for 5 minutes. Enter the 6-digit number below.
                    </p>
                    {activeChallenge.deliveryMode === 'preview' && activeChallenge.previewOtp && (
                      <div className="mt-2 pt-2 border-t border-[#DFCFC3] dark:border-[#493A34] flex items-center justify-between gap-2">
                        <span className="text-[#8B6D62] dark:text-[#D6B8AA] font-medium">
                          Dev Test OTP:
                        </span>
                        <span
                          data-testid="preview-otp-code"
                          className="font-mono text-sm font-bold tracking-widest bg-[#FFFDFB] dark:bg-[#211A17] px-2.5 py-1 rounded border border-[#DFCFC3] dark:border-[#493A34] text-[#4A3731] dark:text-white"
                        >
                          {activeChallenge.previewOtp}
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="otp-code-input"
                      className="block text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
                    >
                      Enter 6-Digit OTP
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-code-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit code"
                        className="w-full pl-9 pr-3 py-2.5 text-base font-mono tracking-[0.28em] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-lg focus:outline-none focus:border-[#8B6D62]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy || otpCode.length !== 6}
                      className="flex-1 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
                    >
                      {busy ? 'Verifying…' : 'Verify OTP & Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChallenge(null);
                        setOtpCode('');
                        resetMessages();
                      }}
                      className="px-3.5 py-2.5 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#2B221E] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 4: GITHUB LOGIN */}
          {tab === 'github' && (
            <div className="space-y-4">
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] leading-relaxed">
                Sign in with your GitHub account via Firebase Authentication to access your saved
                orders and workspace.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGitHubContinue()}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 text-sm font-semibold bg-[#4A3731] dark:bg-[#F9F2EC] text-white dark:text-[#4A3731] rounded-full hover:opacity-90 disabled:opacity-60 shadow-xs cursor-pointer"
              >
                <GitHubMark className="w-4 h-4" />
                {busy ? 'Opening GitHub…' : 'Continue with GitHub'}
              </button>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F4ECE4] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGithubOtp}
                  onChange={(e) => setRequireGithubOtp(e.target.checked)}
                  className="mt-0.5 accent-[#8B6D62]"
                />
                <span>
                  <strong className="text-[#4A3731] dark:text-white block">
                    Optional: Add 6-digit OTP step after GitHub Login
                  </strong>
                  <span className="text-[#786259] dark:text-[#C9B7AE]">
                    Extra 2-step check for sensitive account actions.
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
