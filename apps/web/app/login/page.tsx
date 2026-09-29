'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Key, Copy, Check, ExternalLink, X, AlertCircle } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Google OAuth Config Modal State
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [personalEmail, setPersonalEmail] = useState('');
  const [personalLoading, setPersonalLoading] = useState(false);

  const callbackUrl = 'http://localhost:5000/api/auth/google/callback';

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('error');
      if (err) {
        if (err === 'google_credentials_missing') {
          setError('Google OAuth credentials not configured yet. Configure your Google Cloud Client ID & Secret below to connect your personal Gmail account.');
          setShowConfigModal(true);
        } else if (err === 'missing_code') {
          setError('Google authentication was cancelled.');
        } else {
          setError('Google authentication failed. Please try again or configure your credentials.');
        }
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isRegister) {
        await api.auth.register(email, password, name || email.split('@')[0]);
      } else {
        await api.auth.login(email, password);
      }
      await refreshUser();
      router.push('/dashboard/scheduled');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    setGoogleLoading(true);
    setError(null);
    window.location.href = api.auth.getGoogleAuthUrl();
  };

  const handleCopyCallback = () => {
    navigator.clipboard.writeText(callbackUrl);
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 2000);
  };

  const handleQuickPersonalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personalEmail.trim() || !personalEmail.includes('@')) {
      setConfigError('Please enter a valid personal email address (e.g. yourname@gmail.com).');
      return;
    }
    setPersonalLoading(true);
    setConfigError(null);
    try {
      await api.auth.quickLogin(personalEmail.trim());
      await refreshUser();
      router.push('/dashboard/scheduled');
    } catch (err: any) {
      setConfigError(err?.response?.data?.error || 'Failed to sign in. Please try again.');
    } finally {
      setPersonalLoading(false);
    }
  };

  const handleSaveGoogleConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setConfigSaving(true);

    try {
      await api.auth.saveGoogleConfig(googleClientId, googleClientSecret);
      setShowConfigModal(false);
      setGoogleLoading(true);
      // Immediately redirect to real Google consent screen
      window.location.href = api.auth.getGoogleAuthUrl();
    } catch (err: any) {
      setConfigError(err?.response?.data?.error || 'Failed to save Google credentials. Please verify your keys.');
    } finally {
      setConfigSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col justify-center items-center px-4 relative">
      {/* Centered Login Card */}
      <div className="w-full max-w-[380px] bg-white border border-[#E5E7EB] rounded-2xl p-8 shadow-sm">
        {/* Title */}
        <h1 className="text-xl font-semibold text-[#202124] text-center mb-6">
          {isRegister ? 'Sign Up' : 'Login'}
        </h1>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">{error}</div>
          </div>
        )}

        {/* Real Google OAuth Login Button */}
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={googleLoading || loading}
          className="w-full h-11 bg-[#E5F7ED] hover:bg-[#d8f2e2] text-[#202124] font-medium text-sm rounded-lg flex items-center justify-center gap-3 transition-colors duration-150 border border-transparent disabled:opacity-60"
        >
          {/* Google G logo */}
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.02h3.86c2.26-2.09 3.685-5.17 3.685-9.12z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3.02c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.12C3.26 21.36 7.37 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.27 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.61H1.26C.46 8.22 0 10.06 0 12s.46 3.78 1.26 5.39l4.01-3.12z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.64 1.26 6.61l4.01 3.12c.95-2.85 3.6-4.98 6.73-4.98z"
            />
          </svg>
          <span>{googleLoading ? 'Redirecting to Google...' : 'Login with Google'}</span>
        </button>

        {/* Small Configure Google OAuth Button */}
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={() => setShowConfigModal(true)}
            className="text-[11px] text-[#00A63C] hover:underline inline-flex items-center gap-1 font-medium"
          >
            <Key className="w-3 h-3" />
            <span>Configure Google Cloud Credentials</span>
          </button>
        </div>

        {/* Divider */}
        <div className="relative my-6 text-center">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-[#E5E7EB]"></div>
          </div>
          <span className="relative bg-white px-3 text-xs text-[#6B7280]">
            or sign up through email
          </span>
        </div>

        {/* Email / Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <div>
              <input
                type="text"
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required={isRegister}
                className="w-full h-11 px-3.5 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-sm text-[#202124] placeholder-[#9CA3AF] focus:outline-none focus:border-[#00A63C] focus:bg-white transition-all"
              />
            </div>
          )}

          <div>
            <input
              type="email"
              placeholder="Email ID"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full h-11 px-3.5 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-sm text-[#202124] placeholder-[#9CA3AF] focus:outline-none focus:border-[#00A63C] focus:bg-white transition-all"
            />
          </div>

          <div>
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full h-11 px-3.5 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-sm text-[#202124] placeholder-[#9CA3AF] focus:outline-none focus:border-[#00A63C] focus:bg-white transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-[#00A63C] hover:bg-[#008f33] text-white font-medium text-sm rounded-lg transition-colors duration-150 mt-2 disabled:opacity-50"
          >
            {loading ? 'Please wait...' : isRegister ? 'Sign Up' : 'Login'}
          </button>
        </form>

        {/* Toggle sign in / register */}
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => setIsRegister(!isRegister)}
            className="text-xs text-[#6B7280] hover:text-[#00A63C] transition-colors"
          >
            {isRegister
              ? 'Already have an account? Login'
              : "Don't have an account? Sign up with personal email"}
          </button>
        </div>
      </div>

      {/* Google OAuth Credentials Configuration Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-[460px] w-full p-6 shadow-xl border border-[#E5E7EB] relative">
            <button
              onClick={() => setShowConfigModal(false)}
              className="absolute top-4 right-4 text-[#9CA3AF] hover:text-[#202124]"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-full bg-[#E5F7ED] flex items-center justify-center text-[#00A63C]">
                <Key className="w-4 h-4" />
              </div>
              <h2 className="text-base font-semibold text-[#202124]">
                Setup Real Google Sign-In
              </h2>
            </div>

            <p className="text-xs text-[#6B7280] mb-4 leading-relaxed">
              To allow personal Gmail accounts to sign in via Google, register an OAuth 2.0 Client ID in your Google Cloud Console.
            </p>

            {configError && (
              <div className="mb-4 p-2.5 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg">
                {configError}
              </div>
            )}

            {/* Option A: Quick 1-Click Personal Login (No Google API keys needed) */}
            <div className="mb-4 p-3.5 bg-[#E5F7ED]/70 border border-[#A7F3D0] rounded-xl">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-[#065F46]">
                  ⚡ 1-Click Login with Personal Email
                </span>
                <span className="text-[10px] bg-[#00A63C] text-white px-2 py-0.5 rounded-full font-medium">
                  Instant
                </span>
              </div>
              <p className="text-[11px] text-[#047857] mb-2.5 leading-tight">
                No Google Cloud credentials needed. Enter your email (e.g. harsh@gmail.com) to access your dashboard immediately:
              </p>
              <form onSubmit={handleQuickPersonalLogin} className="flex gap-2">
                <input
                  type="email"
                  placeholder="e.g. harsh@gmail.com"
                  value={personalEmail}
                  onChange={(e) => setPersonalEmail(e.target.value)}
                  className="flex-1 h-9 px-3 bg-white border border-[#A7F3D0] rounded-lg text-xs text-[#202124] focus:outline-none focus:border-[#00A63C]"
                />
                <button
                  type="submit"
                  disabled={personalLoading}
                  className="px-3.5 h-9 bg-[#00A63C] hover:bg-[#008f33] text-white text-xs font-medium rounded-lg shrink-0 transition-colors disabled:opacity-60"
                >
                  {personalLoading ? 'Logging in...' : 'Sign In Now'}
                </button>
              </form>
            </div>

            <div className="relative my-4 text-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#E5E7EB]"></div>
              </div>
              <span className="relative bg-white px-2 text-[10px] uppercase font-semibold text-[#9CA3AF]">
                Or Configure Real Google OAuth API Keys
              </span>
            </div>

            {/* Step 1: Callback URI instruction */}
            <div className="mb-4 p-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg">
              <span className="text-[11px] font-semibold text-[#374151] block mb-1">
                Authorized Redirect URI for Google Cloud:
              </span>
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border border-[#E5E7EB] rounded text-xs font-mono text-[#111827]">
                <span className="truncate">{callbackUrl}</span>
                <button
                  type="button"
                  onClick={handleCopyCallback}
                  className="ml-2 text-[#00A63C] hover:text-[#008f33] shrink-0 inline-flex items-center gap-1 text-[11px] font-sans font-medium"
                >
                  {copiedCallback ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="mt-2 text-[11px] text-[#00A63C] hover:underline inline-flex items-center gap-1"
              >
                <span>Open Google Cloud Credentials Console</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Step 2: Credentials Form */}
            <form onSubmit={handleSaveGoogleConfig} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                  Google Client ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. 123456789-abc.apps.googleusercontent.com"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  required
                  className="w-full h-10 px-3 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-xs text-[#202124] focus:outline-none focus:border-[#00A63C] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                  Google Client Secret
                </label>
                <input
                  type="password"
                  placeholder="e.g. GOCSPX-xxxxxxxxxxxxxxxx"
                  value={googleClientSecret}
                  onChange={(e) => setGoogleClientSecret(e.target.value)}
                  required
                  className="w-full h-10 px-3 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-xs text-[#202124] focus:outline-none focus:border-[#00A63C] focus:bg-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-3.5 py-2 text-xs font-medium text-[#6B7280] hover:text-[#202124]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={configSaving}
                  className="px-4 py-2 bg-[#00A63C] hover:bg-[#008f33] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                >
                  {configSaving ? 'Saving & Connecting...' : 'Save & Login with Google'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
