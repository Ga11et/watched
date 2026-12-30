import {
  type CanActivate,
  ForbiddenException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from './users.constants';

export const userOrAdminGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user.role !== UserRole.USER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Cannot edit this user');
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

export const emptyBodyGuard: CanActivate = {
  canActivate(context) {
    const { headers } = context.switchToHttp().getRequest<RequestWithUser>();
    if (Number(headers['content-length']) > 0 || headers['transfer-encoding']) {
      throw new UnprocessableEntityException('Тело запроса не допускается');
    }
    return true;
  },
};
