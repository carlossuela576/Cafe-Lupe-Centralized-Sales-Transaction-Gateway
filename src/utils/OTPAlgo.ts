/**
 * OTP Generation & Verification Utility (Revision 004)
 * Note: Uses prototype Math.random() 8-digit numeric generation as specified in Revision 004.
 */

export const OTP_LENGTH = 8;

/**
 * Generates an 8-digit numeric OTP string (e.g., "04829173").
 */
export function generateNumericOtp(): string {
  try {
    let otp = '';
    for (let i = 0; i < OTP_LENGTH; i++) {
      const digit = Math.floor(Math.random() * 10);
      otp += String(digit);
    }
    return otp;
  } catch (err) {
    throw new Error(
      err instanceof Error ? `Failed to generate OTP: ${err.message}` : 'Failed to generate OTP.'
    );
  }
}

/**
 * Strictly accepts only a single ASCII digit 0-9. Returns empty string for non-digits.
 */
export function sanitizeNumericDigit(raw: string): string {
  if (!raw) return '';
  const digits = raw.replace(/[^0-9]/g, '');
  return digits.length > 0 ? digits.slice(-1) : '';
}

/**
 * Compares generated OTP (`otpTemp`) against user input OTP.
 * Returns { allowPasswordChange: boolean, error?: string }.
 */
export function verifyOtp(
  otpTemp: string,
  userInputOtp: string
): { allowPasswordChange: boolean; error?: string } {
  try {
    const expected = String(otpTemp || '').trim();
    const candidate = String(userInputOtp || '').trim();

    if (!/^\d{8}$/.test(expected)) {
      return { allowPasswordChange: false, error: 'Invalid or expired OTP session. Please request a new OTP.' };
    }
    if (!/^\d{8}$/.test(candidate)) {
      return { allowPasswordChange: false, error: 'Please complete all 8 numeric digits.' };
    }
    if (expected === candidate) {
      return { allowPasswordChange: true };
    }
    return { allowPasswordChange: false, error: 'Incorrect OTP code. Please check the alert and try again.' };
  } catch (err) {
    throw new Error(
      err instanceof Error ? `OTP verification error: ${err.message}` : 'OTP verification failed.'
    );
  }
}

/**
 * Standard email validation regex used by Forgot Password and Events Contact forms.
 */
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}
