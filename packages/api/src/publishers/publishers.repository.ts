import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { ListPublishersQueryDto } from './dto/query/list-publishers-query.dto';
import { Publisher } from './entities/publisher.entity';

@Injectable()
export class PublishersRepository {
  constructor(
    @InjectRepository(Publisher)
    private readonly publishers: Repository<Publisher>,
  ) {}

  findAll({
    search,
    sortBy = 'fullName',
    sortOrder = 'ASC',
    limit,
  }: ListPublishersQueryDto): Promise<Publisher[]> {
    const query = this.publishers.createQueryBuilder('publisher');
    if (search !== undefined) {
      query.where('STRPOS(LOWER(publisher.fullName), LOWER(:search)) > 0', {
        search,
      });
    }
    return query
      .orderBy(`publisher.${sortBy}`, sortOrder)
      .addOrderBy('publisher.id', 'ASC')
      .limit(limit)
      .getMany();
  }

  count(): Promise<number> {
    return this.publishers.count();
  }

  findById(
    id: string,
    manager: EntityManager = this.publishers.manager,
  ): Promise<Publisher | null> {
    return manager.findOne(Publisher, {
      where: { id },
      relations: { games: true },
      order: { games: { id: 'ASC' } },
    });
  }

  findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Publisher | null> {
    return manager.findOne(Publisher, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  save(publisher: Publisher, manager: EntityManager): Promise<Publisher> {
    return manager.save(Publisher, publisher);
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Publisher, id);
  }
}
