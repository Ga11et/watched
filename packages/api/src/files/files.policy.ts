import type { AuthUser } from '../auth/auth.types';
import { UserRole } from '../users/entities/user.entity';

export function canUploadFile(actor: AuthUser): boolean {
  return actor.role === UserRole.USER || actor.role === UserRole.ADMIN;
}
