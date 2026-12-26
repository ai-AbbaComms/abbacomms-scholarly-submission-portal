export type PasswordCheck = {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  passed: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: "Weak" | "Fair" | "Good" | "Strong";
};

export function evaluatePassword(password: string): PasswordCheck {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(password);

  const passed = minLength && hasUpper && hasLower && hasNumber && hasSymbol;
  const count = [minLength, hasUpper, hasLower, hasNumber, hasSymbol].filter(Boolean).length;
  const score = (count <= 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4) as 0 | 1 | 2 | 3 | 4;
  const finalScore = password.length === 0 ? 0 : score;
  const label =
    finalScore <= 1 ? "Weak" : finalScore === 2 ? "Fair" : finalScore === 3 ? "Good" : "Strong";

  return { minLength, hasUpper, hasLower, hasNumber, hasSymbol, passed, score: finalScore, label };
}

export function friendlyAuthError(raw: string): {
  message: string;
  unconfirmedEmail?: boolean;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
} {
  const lower = raw.toLowerCase();
  if (lower.includes("email not confirmed")) {
    return {
      message: "Your email address has not been confirmed yet. Please check your inbox or resend the confirmation email below.",
      unconfirmedEmail: true,
    };
  }
  if (lower.includes("invalid login credentials") || lower.includes("invalid_credentials")) {
    return {
      message: "Incorrect email address or password. Please check your credentials or use “Forgot password?”.",
    };
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return {
      message: "An account with this email address already exists. Sign in instead or reset your password.",
    };
  }
  const secMatch = lower.match(/(?:after|in|wait)\s+(\d{1,3})\s+second/);
  if (
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("only request this after") ||
    lower.includes("over_email_send_rate_limit")
  ) {
    const secs = secMatch ? Math.max(5, Math.min(300, Number(secMatch[1]))) : 60;
    return {
      message: `A link was already sent recently. Check your inbox (and spam/junk folder) or wait ${secs} seconds before requesting another.`,
      rateLimited: true,
      retryAfterSeconds: secs,
    };
  }
  if (lower.includes("same password") || lower.includes("different from the old password")) {
    return {
      message: "Please choose a new password that is different from your previous password.",
    };
  }
  return { message: raw || "We couldn’t complete that request. Please try again." };
}
