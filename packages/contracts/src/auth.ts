import { z } from 'zod';
import { Email, IndianMobile, PersonName } from './primitives';

/**
 * NIST SP 800-63B-4: a password used as the only factor needs at least 15 characters and no
 * composition rules. Capped at 128 so hashing cannot be abused. Blocklist checks live in identity.
 */
export const Password = z.string().min(15, 'Use at least 15 characters').max(128);

export const RegisterInput = z.object({
  name: PersonName,
  email: Email,
  password: Password,
  phone: IndianMobile.optional(),
  /** DPDP Act 2023: registration requires explicit, recorded consent. */
  acceptTerms: z.literal(true, 'You must accept the terms and privacy notice'),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({ email: Email, password: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof LoginInput>;

export const RefreshInput = z.object({ refreshToken: z.string().min(20).max(512) });

export const UpdateProfileInput = z
  .object({
    name: PersonName.optional(),
    phone: IndianMobile.nullable().optional(),
    homeCityCode: z.string().length(3).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateProfileInput = z.infer<typeof UpdateProfileInput>;

export const Role = z.enum(['USER', 'ADMIN']);

export const UserDto = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  homeCityCode: z.string().nullable(),
  role: Role,
  createdAt: z.string(),
  /** When the current `phone` was verified by a one-time code; null when it is not verified. */
  phoneVerifiedAt: z.string().nullable(),
});
export type UserDto = z.infer<typeof UserDto>;

export const AuthResult = z.object({
  user: UserDto,
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string(),
  refreshTokenExpiresAt: z.string(),
});
export type AuthResult = z.infer<typeof AuthResult>;

/** Purposes a user consents to at registration (DPDP Act 2023, s.6). */
export const ConsentPurpose = z.enum(['account', 'group-booking-data-sharing']);
export type ConsentPurpose = z.infer<typeof ConsentPurpose>;

export const ConsentDto = z.object({
  id: z.string(),
  purpose: ConsentPurpose,
  policyVersion: z.string(),
  grantedAt: z.string(),
  withdrawnAt: z.string().nullable(),
});
export type ConsentDto = z.infer<typeof ConsentDto>;

/** DELETE /me: re-authenticate with the current password before erasure. */
export const EraseAccountInput = z.object({ password: z.string().min(1).max(128) });
export type EraseAccountInput = z.infer<typeof EraseAccountInput>;

/** Claims carried in the access token. */
export interface AccessClaims {
  sub: string;
  role: 'USER' | 'ADMIN';
  name: string;
  /**
   * Phone verified (F6). Identity always sets it; a token without it counts as not verified.
   * Services that require a verified number check `pv === true`.
   */
  pv?: boolean;
}

/**
 * POST /me/phone/verification: send a one-time code to an Indian mobile number (+91 only, so
 * no international SMS can be triggered: toll-fraud / SMS-pumping guard).
 */
export const PhoneVerificationRequest = z.object({ phone: IndianMobile });
export type PhoneVerificationRequest = z.infer<typeof PhoneVerificationRequest>;

/** POST /me/phone/verification/confirm: the 6-digit code from the SMS. */
export const PhoneVerificationConfirm = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'Enter the 6-digit code'),
});
export type PhoneVerificationConfirm = z.infer<typeof PhoneVerificationConfirm>;

/** A pending code: where it was sent (masked) and when it expires / may be resent. */
export const PhoneVerificationChallengeDto = z.object({
  maskedPhone: z.string(),
  expiresAt: z.string(),
  resendAvailableAt: z.string(),
  /**
   * PUBLIC DEMO deployments only (identity PUBLIC_DEMO=true): the code itself, shown on screen
   * because no SMS is sent. Never present on a real deployment.
   */
  demoCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});
export type PhoneVerificationChallengeDto = z.infer<typeof PhoneVerificationChallengeDto>;

/** Error reasons of the phone verification endpoints and of the groups gate. */
export const PHONE_VERIFICATION_REQUIRED = 'PHONE_VERIFICATION_REQUIRED';

/**
 * +919876543210 → "+91 98xxxxxx10": the first two and last two digits, so a person can recognise
 * their own number without it being readable over a shoulder or in a screenshot.
 */
export function maskIndianMobile(phone: string): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return '+91 xxxxxxxxxx';
  return `+91 ${digits.slice(0, 2)}xxxxxx${digits.slice(-2)}`;
}

/** GET /admin/users: keyset pagination (newest first); cursor is opaque. */
export const AdminUserListQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminUserListQuery = z.infer<typeof AdminUserListQuery>;

export const AdminUserListResponse = z.object({
  items: z.array(UserDto),
  nextCursor: z.string().nullable(),
});
export type AdminUserListResponse = z.infer<typeof AdminUserListResponse>;

export const AdminUserStats = z.object({
  totalUsers: z.number().int(),
  newUsersLast7Days: z.number().int(),
  admins: z.number().int(),
});
export type AdminUserStats = z.infer<typeof AdminUserStats>;
