import type { ConsentDto, UserDto } from '@ft/contracts';
import type { ConsentRow, UserRow } from '../db/schema';

/** The only way a user row leaves the service: an explicit allow-list (never password_hash). */
export function toUserDto(u: UserRow): UserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    homeCityCode: u.homeCityCode,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
    phoneVerifiedAt: u.phoneVerifiedAt ? u.phoneVerifiedAt.toISOString() : null,
  };
}

export function toConsentDto(c: ConsentRow): ConsentDto {
  return {
    id: c.id,
    purpose: c.purpose as ConsentDto['purpose'],
    policyVersion: c.policyVersion,
    grantedAt: c.grantedAt.toISOString(),
    withdrawnAt: c.withdrawnAt ? c.withdrawnAt.toISOString() : null,
  };
}
