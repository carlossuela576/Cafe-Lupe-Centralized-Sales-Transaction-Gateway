import React, { useEffect, useRef, useState } from 'react';
import { store } from '../../db/store';
import {
  OTP_LENGTH,
  generateNumericOtp,
  sanitizeNumericDigit,
  verifyOtp,
} from '../../utils/OTPAlgo';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';

interface OTPConfirmationViewProps {
  email: string;
  initialOtpTemp: string;
  onPasswordUpdated: (email: string) => void;
  onBackToLogin: () => void;
}

export const OTPConfirmationView: React.FC<OTPConfirmationViewProps> = ({
  email,
  initialOtpTemp,
  onPasswordUpdated,
  onBackToLogin,
}) => {
  const [otpTemp, setOtpTemp] = useState(initialOtpTemp);
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [isErrorState, setIsErrorState] = useState(false);
  const [isDisabled, setIsDisabled] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [allowPasswordChange, setAllowPasswordChange] = useState(false);

  // New Password form state
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const errorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    inputRefs.current[0]?.focus();
    return () => {
      if (errorTimerRef.current) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, []);

  const autoClearField = () => {
    setDigits(Array(OTP_LENGTH).fill(''));
    setIsErrorState(false);
    setIsDisabled(false);
    window.setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 30);
  };

  const evaluateSubmittedOtp = (candidateDigits: string[]) => {
    try {
      const joined = candidateDigits.join('');
      if (joined.length !== OTP_LENGTH) return;

      const result = verifyOtp(otpTemp, joined);
      if (result.allowPasswordChange) {
        setErrorMsg(null);
        setIsErrorState(false);
        setAllowPasswordChange(true);
        return;
      }

      // Wrong OTP: red outline + subtle shake for 2 seconds, then autoClearField()
      setErrorMsg(result.error || 'Incorrect OTP code. Please retry.');
      setIsErrorState(true);
      setIsDisabled(true);

      if (errorTimerRef.current) {
        window.clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = window.setTimeout(() => {
        autoClearField();
      }, 2000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify OTP.');
      setIsErrorState(true);
      setIsDisabled(true);
      errorTimerRef.current = window.setTimeout(() => {
        autoClearField();
      }, 2000);
    }
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    if (isDisabled || allowPasswordChange) return;

    // Ignore non-numeric characters completely
    const sanitized = sanitizeNumericDigit(rawValue);
    if (rawValue !== '' && sanitized === '') {
      return;
    }

    if (errorMsg) setErrorMsg(null);

    const next = [...digits];
    next[index] = sanitized;
    setDigits(next);

    if (sanitized !== '') {
      if (index < OTP_LENGTH - 1) {
        inputRefs.current[index + 1]?.focus();
      }
      if (next.every((d) => /^\d$/.test(d))) {
        evaluateSubmittedOtp(next);
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isDisabled || allowPasswordChange) return;

    // Hold back non-digit typed characters while preserving navigation/editing shortcuts
    if (
      e.key.length === 1 &&
      !/^[0-9]$/.test(e.key) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        setDigits(next);
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (isDisabled || allowPasswordChange) return;

    const pastedDigits = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, OTP_LENGTH);
    if (!pastedDigits) return;

    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pastedDigits.length; i++) {
      next[i] = pastedDigits[i];
    }
    setDigits(next);

    if (pastedDigits.length === OTP_LENGTH) {
      inputRefs.current[OTP_LENGTH - 1]?.focus();
      evaluateSubmittedOtp(next);
    } else {
      inputRefs.current[pastedDigits.length]?.focus();
    }
  };

  const handleResendOtp = () => {
    try {
      const nextOtp = generateNumericOtp();
      setOtpTemp(nextOtp);
      setErrorMsg(null);
      autoClearField();
      window.alert(
        `Cafe Lupe Prototype Password Reset\n\nYour new 8-digit OTP code for ${email} is:\n${nextOtp}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to regenerate OTP.');
    }
  };

  const newPassword = (userInput: string) => {
    try {
      const res = store.updateUserPassword(email, userInput);
      if (!res.success) {
        setErrorMsg(res.error || 'Failed to update password.');
        return;
      }
      setPasswordSaved(true);
      window.setTimeout(() => {
        onPasswordUpdated(email);
      }, 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save new password.');
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPass.length < 4) {
      setErrorMsg('New password must be at least 4 characters long.');
      return;
    }
    if (newPass !== confirmPass) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    newPassword(newPass);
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
            {allowPasswordChange
              ? 'OTP verified. Create a new staff password below.'
              : 'Enter the 8-digit numeric verification code shown in your alert prompt.'}
          </p>
        </div>
        <div className="text-xs text-[#1A1A1A]/70 font-medium mt-8 md:mt-0">
          Cafe Lupe Antipolo · Account Recovery
        </div>
      </div>

      {/* Right 50% OTP / Password Reset Card */}
      <div className="md:w-1/2 flex-1 flex items-center justify-center p-6 sm:p-10 bg-[#F7F7F7]">
        <div className="w-full max-w-lg bg-white rounded-2xl p-7 sm:p-8 border border-gray-200/90">
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#1A1A1A] mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to log in
          </button>

          {!allowPasswordChange ? (
            <>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFE27A] flex items-center justify-center text-[#1A1A1A] shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight">
                    OTP verification
                  </h2>
                  <p className="text-xs text-gray-500">
                    Verifying <strong className="text-[#1A1A1A]">{email}</strong>
                  </p>
                </div>
              </div>

              <p className="text-xs text-gray-500 mt-4 mb-5 leading-relaxed">
                Enter the 8-digit numeric code. Submission triggers automatically once all 8 boxes are filled.
              </p>

              {/* 8 Single-Digit OTP Boxes Styled per otpState_UI_reference */}
              <div
                className={`flex items-center justify-center gap-2 sm:gap-2.5 my-5 ${
                  isErrorState ? 'animate-otp-shake' : ''
                }`}
              >
                {digits.map((digit, idx) => {
                  const isFilled = digit !== '';
                  const isFocused = focusedIndex === idx && !isDisabled;

                  let boxStyle =
                    'border border-gray-300 bg-white text-gray-400';
                  if (isErrorState) {
                    boxStyle =
                      'border-2 border-[#DC2626] bg-white text-[#1A1A1A] shadow-[0_0_0_2px_rgba(220,38,38,0.12)]';
                  } else if (isDisabled) {
                    boxStyle =
                      'border border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed';
                  } else if (isFocused) {
                    boxStyle =
                      'border-2 border-blue-600 bg-white text-[#1A1A1A] ring-2 ring-blue-100';
                  } else if (isFilled) {
                    boxStyle =
                      'border border-gray-300 bg-white text-[#1A1A1A] font-extrabold';
                  }

                  return (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      aria-label={`OTP digit ${idx + 1} of ${OTP_LENGTH}`}
                      value={digit}
                      placeholder="0"
                      disabled={isDisabled}
                      onFocus={() => setFocusedIndex(idx)}
                      onBlur={() => setFocusedIndex(-1)}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleKeyDown(idx, e)}
                      onPaste={handlePaste}
                      className={`w-9 h-12 sm:w-11 sm:h-14 rounded-xl text-center text-base sm:text-lg font-mono font-bold tabular-nums outline-none transition-all placeholder:text-gray-300 ${boxStyle}`}
                    />
                  );
                })}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold text-center"
                >
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                <span className="text-gray-500">Didn&apos;t catch the alert code?</span>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={isDisabled}
                  className="font-bold text-[#1A1A1A] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Regenerate OTP
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-9 h-9 rounded-xl bg-[#FFE27A] flex items-center justify-center text-[#1A1A1A] shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-[#1A1A1A] tracking-tight">
                    Set new password
                  </h2>
                  <p className="text-xs text-gray-500">
                    OTP verified for <strong className="text-[#1A1A1A]">{email}</strong>
                  </p>
                </div>
              </div>

              {errorMsg && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
                  {errorMsg}
                </div>
              )}

              {passwordSaved ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Password updated! Returning you to the log-in screen...
                </div>
              ) : (
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      New password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="Enter new password"
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-[#1A1A1A] cursor-pointer"
                        aria-label={showNewPass ? 'Hide password' : 'Show password'}
                      >
                        {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                      Confirm new password
                    </label>
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-[#1A1A1A] text-sm sm:text-xs text-[#1A1A1A] bg-white outline-none"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs transition-colors cursor-pointer min-h-[42px]"
                  >
                    Save new password
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
