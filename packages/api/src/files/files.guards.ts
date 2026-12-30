import {
  type CanActivate,
  ForbiddenException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from '../users/entities/user.entity';

export const userOrAdminGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user.role !== UserRole.USER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Access denied');
    }
    return true;
  },
};

export const multipartOnlyGuard: CanActivate = {
  canActivate(context) {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.is('multipart/form-data')) {
      throw new UnsupportedMediaTypeException('Ожидается multipart/form-data');
    }
    return true;
  },
};
