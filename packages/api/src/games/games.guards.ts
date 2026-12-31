import { type CanActivate, ForbiddenException } from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from '../users/users.constants';

export const adminOnlyGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  },
};
