import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  mixin,
  type Type,
} from '@nestjs/common';
import type { RequestWithUser } from '../auth/auth.types';
import { UserRole } from '../users/users.constants';
import { UserListsService } from './user-lists.service';
import type { ListReadAccess, UserListCounts } from './user-lists.types';

export const listReadGuard: CanActivate = {
  canActivate(context) {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithUser & ListReadAccess>();
    request.ownerScope =
      request.user.role === UserRole.ADMIN ? 'all' : 'active';
    return true;
  },
};

export const userOrAdminGuard: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<RequestWithUser>();
    if (user.role !== UserRole.USER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Access denied');
    }
    return true;
  },
};

// Сохраняем проверку владельца до валидации DTO на старых PUT и DELETE.
function entryGuard(list: keyof UserListCounts): Type<CanActivate> {
  @Injectable()
  class EntryGuard implements CanActivate {
    constructor(private readonly lists: UserListsService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
      const { user, params } = context
        .switchToHttp()
        .getRequest<RequestWithUser>();
      if (user.role === UserRole.ADMIN) return true;
      if (user.role !== UserRole.USER || typeof params.id !== 'string') {
        throw new ForbiddenException('Access denied');
      }
      await this.lists.checkEntryOwner(list, {
        actorId: user.id,
        entryId: params.id,
      });
      return true;
    }
  }
  return mixin(EntryGuard);
}

export const bookEntryGuard = entryGuard('books');
export const movieEntryGuard = entryGuard('movies');
export const seriesEntryGuard = entryGuard('series');
export const gameEntryGuard = entryGuard('games');
