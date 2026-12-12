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
  acceptTerms: z.literal(true).optional(),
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

/** Claims carried in the access token. */
export interface AccessClaims {
  sub: string;
  role: 'USER' | 'ADMIN';
  name: string;
}
