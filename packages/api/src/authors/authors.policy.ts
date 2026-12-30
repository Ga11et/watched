import type { AuthUser } from '../auth/auth.types';
import { UserRole } from '../users/entities/user.entity';

export function canManageAuthors(actor: AuthUser): boolean {
  return actor.role === UserRole.ADMIN;
}
