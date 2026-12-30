import {
  type CanActivate,
  ForbiddenException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from '../users/entities/user.entity';

export const catalogReaderGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (
      user.role !== UserRole.GUEST &&
      user.role !== UserRole.USER &&
      user.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    return true;
  },
};

export const adminOnlyGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  },
};

export const jsonOnlyGuard: CanActivate = {
  canActivate(context) {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.is('application/json')) {
      throw new UnsupportedMediaTypeException('Ожидается application/json');
    }
    return true;
  },
};
