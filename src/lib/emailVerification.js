import { createHash, randomBytes } from 'crypto';
import { canonicalEmail } from './botProtection';
import { sendVerificationEmail } from './accountEmails';
import { setEmailVerificationToken } from './db/users';
import { DAY_MS, HOUR_MS, consumeRateLimits } from './persistentRateLimit';

export const hashVerificationToken = (token) => createHash('sha256').update(String(token)).digest('hex');

/** Sends a new link; the previous one stops working. Returns 'sent', 'limited' or 'failed'. */
export async function issueVerificationEmail(user) {
  const budget = await consumeRateLimits([
    { key: `verification-email:to:${canonicalEmail(user.email)}`, limit: 4, windowMs: DAY_MS },
    // The daily quota of the mail provider is shared with the order emails.
    { key: 'verification-email:hour', limit: 20, windowMs: HOUR_MS },
    { key: 'verification-email:day', limit: 60, windowMs: DAY_MS }
  ]);
  if (!budget.allowed) return 'limited';

  const token = randomBytes(32).toString('hex');
  await setEmailVerificationToken(user.id, {
    tokenHash: hashVerificationToken(token),
    expiresAt: new Date(Date.now() + DAY_MS).toISOString()
  });
  const result = await sendVerificationEmail({ email: user.email, name: user.first_name, token });
  return result?.success ? 'sent' : 'failed';
}
