import { isEmail } from 'class-validator';
import type {
  CreateUserInput,
  StoredUser,
  TakenIdentifiers,
  UpdateUserInput,
  UserProfile,
} from './users.types';

export function newUserProfile(input: CreateUserInput): UserProfile {
  return {
    name: input.name.trim(),
    username: input.username?.trim() || null,
    email: input.email?.trim() || null,
  };
}

export function normalizeUser(fields: UpdateUserInput): UpdateUserInput {
  const { name, username, email } = fields;
  return {
    ...(name !== undefined && { name: name.trim() }),
    ...(username !== undefined && { username: username?.trim() ?? null }),
    ...(email !== undefined && { email: email?.trim() ?? null }),
  };
}

// Проверяем весь итоговый профиль, включая прежние значения пропущенных полей.
export function validateUser(user: UserProfile): Record<string, string> {
  const violations: Record<string, string> = {};
  const nameLength = [...user.name.trim()].length;

  if (nameLength === 0) {
    violations.name = 'Name is required';
  } else if (nameLength > 255) {
    violations.name = 'Name must be at most 255 characters';
  }

  if (user.username !== null && !/^[A-Za-z0-9_]{1,50}$/.test(user.username)) {
    violations.username =
      'Username must contain 1 to 50 Latin letters, digits or underscores';
  }

  if (user.email !== null && !isEmail(user.email)) {
    violations.email = 'Email must be a valid email address';
  }

  if (user.username === null && user.email === null) {
    violations.username = 'Username or email is required';
    violations.email = 'Username or email is required';
  }

  return violations;
}

export function validateNewUser(
  profile: UserProfile,
  password: string,
): Record<string, string> {
  const violations = validateUser(profile);
  if (!password.trim()) violations.password = 'Password is required';
  return violations;
}

export function identifierViolations(
  taken: TakenIdentifiers,
): Record<string, string> {
  return {
    ...(taken.username && { username: 'Username already exists' }),
    ...(taken.email && { email: 'Email already exists' }),
  };
}

export function hasUserChanges(current: StoredUser, next: StoredUser): boolean {
  return (
    next.name !== current.name ||
    next.username !== current.username ||
    next.email !== current.email ||
    next.role !== current.role ||
    next.isActive !== current.isActive
  );
}
