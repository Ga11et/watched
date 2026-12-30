import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { ListDevelopersQueryDto } from './dto/query/list-developers-query.dto';
import { Developer } from './entities/developer.entity';

@Injectable()
export class DevelopersRepository {
  constructor(
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
  ) {}

  findAll({
    search,
    sortBy = 'fullName',
    sortOrder = 'ASC',
    limit,
  }: ListDevelopersQueryDto): Promise<Developer[]> {
    const query = this.developers.createQueryBuilder('developer');
    if (search !== undefined) {
      query.where('STRPOS(LOWER(developer.fullName), LOWER(:search)) > 0', {
        search,
      });
    }
    return query
      .orderBy(`developer.${sortBy}`, sortOrder)
      .addOrderBy('developer.id', 'ASC')
      .limit(limit)
      .getMany();
  }

  count(): Promise<number> {
    return this.developers.count();
  }

  findById(
    id: string,
    manager: EntityManager = this.developers.manager,
  ): Promise<Developer | null> {
    return manager.findOne(Developer, {
      where: { id },
      relations: { games: true },
      order: { games: { id: 'ASC' } },
    });
  }

  findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Developer | null> {
    return manager.findOne(Developer, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  save(developer: Developer, manager: EntityManager): Promise<Developer> {
    return manager.save(Developer, developer);
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Developer, id);
  }
}
