import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { DevelopersForGamesService } from '../../developers/developers-for-games.service';
import { PublishersForGamesService } from '../../publishers/publishers-for-games.service';
import type { CheckGameCompaniesResult, GameCompanies } from '../games.types';

@Injectable()
export class CheckGameCompaniesQuery {
  constructor(
    private readonly publishers: PublishersForGamesService,
    private readonly developers: DevelopersForGamesService,
  ) {}

  async execute(
    { publisherIds, developerIds }: GameCompanies,
    manager: EntityManager,
  ): Promise<CheckGameCompaniesResult> {
    try {
      const publishers = await this.publishers.missingIdsForUpdate(
        publisherIds ?? [],
        manager,
      );
      if (publishers.length) {
        return {
          status: 'error',
          details: {
            code: 'invalid',
            violations: {
              publisherIds: `Издатели не найдены: ${publishers.join(', ')}`,
            },
          },
          message: 'Не найдены издатели игры',
        };
      }
      const developers = await this.developers.missingIdsForUpdate(
        developerIds ?? [],
        manager,
      );
      if (developers.length) {
        return {
          status: 'error',
          details: {
            code: 'invalid',
            violations: {
              developerIds: `Разработчики не найдены: ${developers.join(', ')}`,
            },
          },
          message: 'Не найдены разработчики игры',
        };
      }
      return {
        status: 'success',
        details: [],
        message: 'Связи игры проверены',
      };
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось проверить связи игры',
      };
    }
  }
}
