'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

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

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('error');
      if (err) {
        setError(err === 'missing_code' ? 'Authentication cancelled.' : 'Google authentication failed. Please try email login.');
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
    window.location.href = api.auth.getGoogleAuthUrl();
  };

  return (
    <div className="min-h-screen bg-white flex flex-col justify-center items-center px-4">
      {/* Centered Login Card */}
      <div className="w-full max-w-[380px] bg-white border border-[#E5E7EB] rounded-2xl p-8 shadow-sm">
        {/* Title */}
        <h1 className="text-xl font-semibold text-[#202124] text-center mb-6">
          {isRegister ? 'Sign Up' : 'Login'}
        </h1>

        {error && (
          <div className="mb-4 p-2.5 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg text-center">
            {error}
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
          <span>Login with Google</span>
        </button>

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
              : "Don't have an account? Sign up"}
          </button>
        </div>
      </div>
    </div>
  );
}
