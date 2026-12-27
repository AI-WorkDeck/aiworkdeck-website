/**
 * For the verify scripts. On the international site an account exists, and can pay, only after the terms were agreed to,
 * so a test account is made here the way the registration form makes it. On the mainland site this does nothing.
 */
import { agreementFor, TERMS_VERSION } from '@/lib/terms-consent';
import { grantSignupBonus } from '@/lib/signup-grant';
import { findOrCreateByEmail, updateTermsAcceptance } from '@/lib/users';

export function agreedAccount({ email }: { email?: string; phone?: string }): void {
  if (TERMS_VERSION === null || !email) return;
  const { user, created } = findOrCreateByEmail(email);
  if (created) grantSignupBonus(user.id);
  agreed(user.id);
}
export function agreed(userId: string): void {
  const agreement = agreementFor(TERMS_VERSION, 'signup_page', null);
  if (agreement) updateTermsAcceptance(userId, agreement);
}
