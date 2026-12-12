/**
 * Password checks beyond length (NIST SP 800-63B-4 §3.1.1.2): reject values from a blocklist of
 * commonly used or predictable passwords and context-specific words. No composition rules.
 *
 * The list below is a small hand-curated set of widely known weak passwords, keyboard walks and
 * repetitions; it is NOT a breached-password corpus. A production deployment should additionally
 * check a large corpus (for example the Have I Been Pwned k-anonymity range API).
 * Short classics are kept as defence in depth in case the minimum length is ever lowered.
 */
const LIST = [
  // Widely reported top passwords
  '123456',
  '123456789',
  '12345678',
  '1234567890',
  '12345',
  '1234567',
  '111111',
  '000000',
  '123123',
  '654321',
  '666666',
  '121212',
  '112233',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'abc123',
  'iloveyou',
  'admin',
  'admin123',
  'welcome',
  'welcome123',
  'letmein',
  'monkey',
  'dragon',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'shadow',
  'master',
  'superman',
  'trustno1',
  'zaq12wsx',
  '1q2w3e4r',
  '1qaz2wsx',
  'asdfghjkl',
  'zxcvbnm',
  // Common in India
  'india123',
  'indian',
  'krishna',
  'jaishriram',
  'jaishreeram',
  'omnamahshivaya',
  'saibaba',
  'ganesh',
  'cricket',
  'sachin',
  'iloveindia',
  // 15+ character sequences, repetitions and keyboard walks (pass the length rule)
  '123456789012345',
  '1234567890123456',
  '12345678901234567890',
  '098765432109876',
  '111111111111111',
  '000000000000000',
  '123123123123123',
  'abcdefghijklmno',
  'abcdefghijklmnop',
  'abcdefghijklmnopqrstuvwxyz',
  'aaaaaaaaaaaaaaa',
  'qwertyuiopasdfg',
  'qwertyuiopasdfgh',
  'qwertyuiopasdfghjkl',
  'qwertyuiopasdfghjklzxcvbnm',
  '1q2w3e4r5t6y7u8i',
  '1qaz2wsx3edc4rfv',
  'zaq12wsxcde34rfv',
  'q1w2e3r4t5y6u7i8',
  'asdfghjklasdfgh',
  'passwordpassword',
  'password1234567',
  'password12345678',
  'password123456789',
  'mypassword12345',
  'thisismypassword',
  'mysecretpassword',
  'changemechangeme',
  'letmeinletmein1',
  'iloveyouiloveyou',
  'iloveyou12345678',
  'welcome12345678',
  'welcometoindia1',
  'adminadminadmin',
  'administrator123',
  'qwerty123456789',
  'qwertyqwertyqwerty',
  'correcthorsebatterystaple',
  'correct horse battery staple',
  'jaishriram12345',
  'jaishreeram12345',
  'omnamahshivaya1',
  'india1234567890',
  'iloveindia12345',
  'incredibleindia',
  'incredibleindia1',
  'sachintendulkar',
  'sachintendulkar10',
  'cricketcricket1',
];

export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(LIST.map((p) => p.toLowerCase()));

/** Context-specific words (NIST 800-63B): the service's own name. */
const CONTEXT_WORDS = ['flytogether'];

/** Local parts shorter than this would block ordinary words ("al", "ok"), so they are skipped. */
const MIN_LOCAL_PART = 3;

export interface PolicyIssue {
  path: 'password';
  message: string;
}

/** Returns the reasons a password is unacceptable; an empty array means it passes. */
export function checkPasswordPolicy(password: string, ctx: { email: string }): PolicyIssue[] {
  const pw = password.toLowerCase();
  if (COMMON_PASSWORDS.has(pw) || COMMON_PASSWORDS.has(pw.trim())) {
    return [{ path: 'password', message: 'This password is too common, choose another' }];
  }
  const local = ctx.email.toLowerCase().split('@')[0] ?? '';
  if (local.length >= MIN_LOCAL_PART && pw.includes(local)) {
    return [{ path: 'password', message: 'Password must not contain your email address' }];
  }
  if (CONTEXT_WORDS.some((w) => pw.replace(/[\s._-]/g, '').includes(w))) {
    return [{ path: 'password', message: 'Password must not contain the name of this service' }];
  }
  return [];
}
