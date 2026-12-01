import React, { useState, useEffect } from 'react';
import { User } from '../../types';
import { store } from '../../db/store';
import { ForgotPasswordView } from './ForgotPasswordView';
import { OTPConfirmationView } from './OTPConfirmationView';
import { ChevronDown, ChevronUp, Key, CheckCircle2, Clock, XCircle, Search, Eye, EyeOff, Monitor } from 'lucide-react';

interface LoginViewProps {
  onLoginSuccess: (user: User) => void;
  onOverviewLoginSuccess: (user: User) => void;
  initialEmail?: string;
}

type AuthMode = 'login' | 'register' | 'status' | 'overview_login' | 'forgot' | 'otp';
type RegisterRoleChoice = 'frontdesk' | 'reservations' | 'parking' | 'fnb' | 'accountant' | 'admin';

type StatusLookupState =
  | { kind: 'found'; user: User; checkedAt: string }
  | { kind: 'not_found'; email: string; checkedAt: string }
  | null;

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  onOverviewLoginSuccess,
  initialEmail = '',
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCredsDrawer, setShowCredsDrawer] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regRoleChoice, setRegRoleChoice] = useState<RegisterRoleChoice>('frontdesk');

  // Approval status lookup state
  const [statusEmail, setStatusEmail] = useState('');
  const [statusResult, setStatusResult] = useState<StatusLookupState>(null);

  // Overview Log-in state
  const [overviewEmail, setOverviewEmail] = useState('');
  const [overviewPassword, setOverviewPassword] = useState('');
  const [showOverviewPass, setShowOverviewPass] = useState(false);

  // Forgot Password / OTP flow state
  const [otpEmail, setOtpEmail] = useState('');
  const [otpTemp, setOtpTemp] = useState('');

  useEffect(() => {
    if (initialEmail) {
      setEmail(initialEmail);
      setMode('login');
    }
  }, [initialEmail]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    const res = store.authenticate(email, password);
    if (!res.user) {
      setError(res.error || 'Invalid credentials.');
      return;
    }

    onLoginSuccess(res.user);
  };

  const handleOverviewLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!overviewEmail.trim() || !overviewPassword) {
      setError('Please enter both your staff email and password.');
      return;
    }

    const res = store.verifyOverviewCredentials(overviewEmail, overviewPassword);
    if (!res.user) {
      setError(res.error || 'Staff account does not exist or password is invalid.');
      return;
    }

    onOverviewLoginSuccess(res.user);
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!regName.trim() || !regEmail.trim() || !regPass) {
      setError('All registration fields are required.');
      return;
    }

    const existing = store.findUserByEmail(regEmail);
    if (existing) {
      setError('An account with this email already exists. Log in or check its approval status.');
      return;
    }

    const newUser = store.registerUser(regName.trim(), regEmail.trim(), regPass, regRoleChoice);
    onLoginSuccess(newUser);
  };

  const handleStatusCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = statusEmail.trim();
    if (!trimmed) {
      setError('Please enter your registered email address.');
      return;
    }

    const found = store.findUserByEmail(trimmed);
    const checkedAt = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    if (!found) {
      setStatusResult({ kind: 'not_found', email: trimmed, checkedAt });
      return;
    }

    setStatusResult({ kind: 'found', user: found, checkedAt });
  };

  const handleQuickFill = (presetEmail: string) => {
    if (mode === 'overview_login') {
      setOverviewEmail(presetEmail);
      setOverviewPassword('password123');
    } else {
      setMode('login');
      setEmail(presetEmail);
      setPassword('password123');
    }
    setError(null);
    setNotice(null);
    setShowCredsDrawer(false);
  };

  if (mode === 'forgot') {
    return (
      <ForgotPasswordView
        initialEmail={email}
        onOtpGenerated={(verifiedEmail, generatedOtp) => {
          setOtpEmail(verifiedEmail);
          setOtpTemp(generatedOtp);
          setMode('otp');
        }}
        onBackToLogin={() => {
          setError(null);
          setMode('login');
        }}
      />
    );
  }

  if (mode === 'otp') {
    return (
      <OTPConfirmationView
        email={otpEmail}
        initialOtpTemp={otpTemp}
        onPasswordUpdated={(updatedEmail) => {
          setEmail(updatedEmail);
          setPassword('');
          setOtpTemp('');
          setNotice('Password updated! You can now log in with your new password.');
          setMode('login');
        }}
        onBackToLogin={() => {
          setError(null);
          setOtpTemp('');
          setMode('login');
        }}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-[#F7F7F7] text-[#1A1A1A] selection:bg-[#FFE27A] selection:text-[#1A1A1A]">
      {/* Left 50% Gold Brand Panel */}
      <div className="relative overflow-hidden md:w-1/2 bg-[#FFE27A] px-6 py-9 sm:px-8 sm:py-12 md:px-16 flex flex-col justify-between">
        <img
          src="/assets/aistudio/cafelupeBackground_b4eb12a5.png"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-20 mix-blend-multiply pointer-events-none select-none"
        />

        <div className="relative z-10 w-full flex-1 flex items-center justify-center py-2 sm:py-0">
          <img
            src="/assets/aistudio/cafelupelogo_3e1124ea.png"
            alt="Cafe Lupe Antipolo logo"
            className="w-[325px] sm:w-[380px] max-w-full h-auto object-contain block drop-shadow-[0_2px_8px_rgba(26,26,26,0.12)]"
          />
        </div>

        {/* Revision 004 Credentials Helper Drawer */}
        <div className="relative z-10 mt-6 sm:mt-8 md:mt-0">
          <button
            type="button"
            onClick={() => setShowCredsDrawer(!showCredsDrawer)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1A1A]/75 hover:text-[#1A1A1A] cursor-pointer py-1.5"
          >
            <Key className="w-3.5 h-3.5" />
            <span>Staff credentials directory</span>
            {showCredsDrawer ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showCredsDrawer && (
            <div className="mt-2 p-3.5 bg-white/95 rounded-2xl border border-[#1A1A1A]/15 space-y-2.5 text-xs max-w-md shadow-sm">
              <div className="text-[11px] text-gray-500">
                All staff accounts use password{' '}
                <span className="font-mono font-bold text-[#1A1A1A]">password123</span>. Click to
                fill:
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: 'Cafe Lupe Admin', sub: 'Full system super-role', email: 'admin@cafelupe.com' },
                  { label: 'Front-Desk', sub: '8 merged outlets w/ Gym', email: 'frontdesk@cafelupe.com' },
                  { label: 'Reservations', sub: 'Calendar + bookings', email: 'reservations@cafelupe.com' },
                  { label: 'Accountant', sub: 'Audit, AI & cash', email: 'accountant@cafelupe.com' },
                  { label: 'Parking Lot', sub: 'Standalone outlet', email: 'parking@cafelupe.com' },
                  { label: 'F&B POS', sub: 'Kitchen & POS', email: 'fnb@cafelupe.com' },
                ].map((item) => (
                  <button
                    key={item.email}
                    type="button"
                    onClick={() => handleQuickFill(item.email)}
                    className="px-3 py-2 rounded-xl bg-[#F7F7F7] hover:bg-[#FFE27A] text-left transition-colors cursor-pointer border border-gray-200"
                  >
                    <span className="font-bold text-[#1A1A1A] block truncate text-[11px]">
                      {item.label}
                    </span>
                    <span className="text-[10px] text-gray-500 block truncate">{item.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right 50% Clean Form Panel */}
      <div className="md:w-1/2 flex-1 flex items-center justify-center p-6 sm:p-10 bg-[#F7F7F7]">
        {mode === 'login' && (
          <div className="w-full max-w-md bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
            <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight mb-6">Log in</h2>

            {notice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {notice}
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@cafelupe.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none transition-colors"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-600">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-semibold text-gray-600 hover:text-[#1A1A1A] underline underline-offset-4 cursor-pointer"
                  >
                    ForgotPassword
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode('register');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] font-semibold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Create an account
                </button>
              </div>
            </form>

            <div className="mt-4 pt-3 border-t border-gray-100 flex flex-col items-center gap-2.5 text-center">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setStatusResult(null);
                  setStatusEmail(email);
                  setMode('status');
                }}
                className="text-xs font-semibold text-gray-600 hover:text-[#1A1A1A] underline underline-offset-4 cursor-pointer"
              >
                Check approval status by email
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setOverviewEmail(email);
                  setOverviewPassword('');
                  setMode('overview_login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A1A1A] hover:underline underline-offset-4 cursor-pointer"
              >
                <Monitor className="w-3.5 h-3.5" />
                Overview Log-in
              </button>
            </div>
          </div>
        )}

        {mode === 'overview_login' && (
          <div className="w-full max-w-md bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
            <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight mb-5">
              Overview Log-in
            </h2>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleOverviewLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Staff email
                </label>
                <input
                  type="email"
                  value={overviewEmail}
                  onChange={(e) => setOverviewEmail(e.target.value)}
                  placeholder="frontdesk@cafelupe.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showOverviewPass ? 'text' : 'password'}
                    value={overviewPassword}
                    onChange={(e) => setOverviewPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowOverviewPass((prev) => !prev)}
                    aria-label={showOverviewPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                  >
                    {showOverviewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Enter General Read-Only View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] font-semibold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Back to standard log in
                </button>
              </div>
            </form>
          </div>
        )}

        {mode === 'register' && (
          <div className="w-full max-w-md bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
            <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight">Create account</h2>

            {error && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleRegister} className="space-y-3.5 mt-5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Full name</label>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Ana Reyes"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Email</label>
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="ana.reyes@cafelupe.ph"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Role / Portal
                </label>
                <div className="relative">
                  <select
                    value={regRoleChoice}
                    onChange={(e) => setRegRoleChoice(e.target.value as RegisterRoleChoice)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white appearance-none pr-8 outline-none cursor-pointer"
                  >
                    <option value="frontdesk">Front-Desk (Merged Outlets)</option>
                    <option value="reservations">Reservations Desk</option>
                    <option value="parking">Parking Lot (Standalone)</option>
                    <option value="fnb">F&amp;B POS (Standalone)</option>
                    <option value="accountant">Accountant</option>
                    <option value="admin">Cafe Lupe Admin</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-gray-400 absolute right-3 top-3 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regPass}
                    onChange={(e) => setRegPass(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    title={showRegPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-gray-500 pt-1">
                An Admin or Accountant must approve your account before you can log in.
              </p>

              <div className="pt-1 space-y-2.5">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Request account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] font-semibold text-xs transition-colors cursor-pointer min-h-[42px]"
                >
                  Back to log in
                </button>
              </div>
            </form>
          </div>
        )}

        {mode === 'status' && (
          <div className="w-full max-w-md bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
            <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight">
              Check approval status
            </h2>
            <p className="text-xs text-gray-500 mt-1 mb-5 leading-relaxed">
              Enter the email you used when requesting your staff account.
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleStatusCheck} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                  Registered email
                </label>
                <input
                  type="email"
                  value={statusEmail}
                  onChange={(e) => setStatusEmail(e.target.value)}
                  placeholder="ana.reyes@cafelupe.ph"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none transition-colors"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px] inline-flex items-center justify-center gap-2"
              >
                <Search className="w-3.5 h-3.5" />
                Check approval status
              </button>
            </form>

            {statusResult && (
              <div className="mt-4 rounded-xl border border-gray-200 bg-[#F7F7F7] p-4 space-y-3">
                {statusResult.kind === 'not_found' ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FF5252] text-[#1A1A1A]">
                        <XCircle className="w-3 h-3" />
                        Not found
                      </span>
                      <span className="text-[11px] text-gray-500 tabular-nums">
                        Checked {statusResult.checkedAt}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 pt-1">
                      No account request was found for{' '}
                      <strong className="text-[#1A1A1A]">{statusResult.email}</strong>.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      {statusResult.user.approvalStatus === 'approved' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFE27A] text-[#1A1A1A]">
                          <CheckCircle2 className="w-3 h-3" />
                          Approved
                        </span>
                      )}
                      {statusResult.user.approvalStatus === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white border border-gray-300 text-[#1A1A1A]">
                          <Clock className="w-3 h-3" />
                          Pending
                        </span>
                      )}
                      {statusResult.user.approvalStatus === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FF5252] text-[#1A1A1A]">
                          <XCircle className="w-3 h-3" />
                          Declined
                        </span>
                      )}
                      <span className="text-[11px] text-gray-500 tabular-nums">
                        Checked {statusResult.checkedAt}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs pt-1 border-t border-gray-200/80">
                      <div>
                        <span className="block text-[11px] text-gray-500">Staff</span>
                        <span className="font-semibold text-[#1A1A1A] truncate block">
                          {statusResult.user.name}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] text-gray-500">Portal</span>
                        <span className="font-semibold text-[#1A1A1A] truncate block">
                          {statusResult.user.outletName || statusResult.user.role}
                        </span>
                      </div>
                    </div>

                    {statusResult.user.approvalStatus === 'pending' && (
                      <p className="text-[11px] text-gray-500 leading-relaxed">
                        Your request is awaiting Admin or Accountant approval.
                      </p>
                    )}

                    {statusResult.user.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmail(statusResult.user.email);
                          setPassword('');
                          setError(null);
                          setMode('login');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-[#FFE27A] hover:bg-[#fed650] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer"
                      >
                        Use email to log in
                      </button>
                    )}

                    {statusResult.user.approvalStatus === 'rejected' && (
                      <p className="text-[11px] text-red-700 leading-relaxed">
                        This account request was declined by an Admin or Accountant.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="mt-4">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] font-semibold text-xs transition-colors cursor-pointer min-h-[42px]"
              >
                Back to log in
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
