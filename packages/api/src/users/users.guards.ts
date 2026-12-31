import {
  type CanActivate,
  ForbiddenException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from './users.constants';
import type { UsersAccess, UsersContext } from './users.types';

const accessByRole = {
  [UserRole.ADMIN]: {
    readScope: 'all',
    editScope: 'any',
    canManageAccounts: true,
  },
  [UserRole.USER]: {
    readScope: 'active',
    editScope: 'own',
    canManageAccounts: false,
  },
  [UserRole.GUEST]: {
    readScope: 'active',
    editScope: null,
    canManageAccounts: false,
  },
} satisfies Record<UserRole, Omit<UsersAccess, 'actorId'>>;

export const usersAccessGuard: CanActivate = {
  canActivate(context) {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithUser & UsersContext>();
    const { id, role } = request.user;
    const access = accessByRole[role];
    if (!access) throw new ForbiddenException();
    request.usersAccess = { actorId: id, ...access };
    return true;
  },
};

export const editUserGuard: CanActivate = {
  canActivate(context) {
    const { usersAccess } = context.switchToHttp().getRequest<UsersContext>();
    if (!usersAccess.editScope) {
      throw new ForbiddenException('Cannot edit this user');
    }
    return true;
  },
};

export const manageAccountsGuard: CanActivate = {
  canActivate(context) {
    const { usersAccess } = context.switchToHttp().getRequest<UsersContext>();
    if (!usersAccess.canManageAccounts) {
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
