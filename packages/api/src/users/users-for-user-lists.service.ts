import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { UsersRepository } from './users.repository';
import type { ListOwnerLookup, ListOwnerVisibility } from './users.types';

@Injectable()
export class UsersForUserListsService {
  constructor(private readonly users: UsersRepository) {}

  async ownerVisibility(
    lookup: ListOwnerLookup,
    manager: EntityManager,
  ): Promise<ListOwnerVisibility> {
    try {
      return (await this.users.hasVisibleOwner(lookup, manager))
        ? 'visible'
        : 'hidden';
    } catch {
      return 'internal_error';
    }
  }
}
