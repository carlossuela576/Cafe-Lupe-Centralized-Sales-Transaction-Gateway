import React, { useState } from 'react';
import { store } from '../../db/store';
import { generateNumericOtp, isValidEmail } from '../../utils/OTPAlgo';
import { ArrowLeft, Mail } from 'lucide-react';

interface ForgotPasswordViewProps {
  initialEmail?: string;
  onOtpGenerated: (email: string, otpTemp: string) => void;
  onBackToLogin: () => void;
}

export const ForgotPasswordView: React.FC<ForgotPasswordViewProps> = ({
  initialEmail = '',
  onOtpGenerated,
  onBackToLogin,
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const trimmed = email.trim();
      if (!trimmed || !isValidEmail(trimmed)) {
        setError('Please enter a valid staff email address.');
        return;
      }

      const existing = store.findUserByEmail(trimmed);
      if (!existing) {
        setError("This email doesn't exist");
        return;
      }

      const otpTemp = generateNumericOtp();
      // Prototype OTP delivery via global alert per Revision 004 specification
      window.alert(
        `Cafe Lupe Prototype Password Reset\n\nYour 8-digit OTP code for ${existing.email} is:\n${otpTemp}`
      );
      onOtpGenerated(existing.email, otpTemp);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while initiating password recovery.'
      );
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col md:flex-row bg-[#F7F7F7] text-[#1A1A1A] selection:bg-[#FFE27A] selection:text-[#1A1A1A]">
      {/* Left 50% Gold Brand Panel */}
      <div className="md:w-1/2 bg-[#FFE27A] px-8 py-12 md:px-16 flex flex-col justify-between">
        <div className="hidden md:block" />
        <div className="max-w-md flex flex-col items-start gap-3">
          <img
            src="/assets/aistudio/cafelupelogo_3e1124ea.png"
            alt="Cafe Lupe Antipolo logo"
            className="w-[250px] sm:w-[292px] max-w-full h-auto object-contain block -ml-1 drop-shadow-[0_2px_8px_rgba(26,26,26,0.12)]"
          />
          <p className="text-sm font-medium text-[#1A1A1A]/80 mt-2">
            Staff credential verification &amp; prototype 8-digit numeric OTP recovery.
          </p>
        </div>
        <div className="text-xs text-[#1A1A1A]/70 font-medium mt-8 md:mt-0">
          Cafe Lupe Antipolo · Centralized Transaction Gateway
        </div>
      </div>

      {/* Right 50% Forgot Password Card */}
      <div className="md:w-1/2 flex-1 flex items-center justify-center p-6 sm:p-10 bg-[#F7F7F7]">
        <div className="w-full max-w-md bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#1A1A1A] mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to log in
          </button>

          <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight">Forgot password</h2>
          <p className="text-xs text-gray-500 mt-1 mb-5 leading-relaxed">
            Enter your registered Cafe Lupe staff email address to receive an 8-digit numeric OTP.
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="forgot-email-input"
                className="block text-xs font-semibold text-gray-600 mb-1.5"
              >
                Staff email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="forgot-email-input"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="staff@cafelupe.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none transition-colors"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px]"
            >
              Send 8-digit OTP
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
