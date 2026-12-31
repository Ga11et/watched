import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublishersRepository } from './publishers.repository';

@Injectable()
export class PublishersForGamesService {
  constructor(private readonly publishers: PublishersRepository) {}

  async missingIdsForUpdate(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<readonly string[]> {
    if (!ids.length) return [];
    try {
      const found = await this.publishers.findIdsForUpdate(ids, manager);
      const known = new Set(found.map(({ id }) => id));
      return ids.filter((id) => !known.has(id));
    } catch {
      throw new Error('Не удалось проверить издателей игры');
    }
  }
}
