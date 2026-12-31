import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { DevelopersRepository } from './developers.repository';

@Injectable()
export class DevelopersForGamesService {
  constructor(private readonly developers: DevelopersRepository) {}

  async missingIdsForUpdate(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<readonly string[]> {
    if (!ids.length) return [];
    try {
      const found = await this.developers.findIdsForUpdate(ids, manager);
      const known = new Set(found.map(({ id }) => id));
      return ids.filter((id) => !known.has(id));
    } catch {
      throw new Error('Не удалось проверить разработчиков игры');
    }
  }
}
