import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { ListDirectorsQueryDto } from './dto/query/list-directors-query.dto';
import { Director } from './entities/director.entity';

@Injectable()
export class DirectorsRepository {
  constructor(
    @InjectRepository(Director)
    private readonly directors: Repository<Director>,
  ) {}

  findAll({
    search,
    sortBy = 'fullName',
    sortOrder = 'ASC',
    limit,
  }: ListDirectorsQueryDto): Promise<Director[]> {
    const query = this.directors.createQueryBuilder('director');
    if (search !== undefined) {
      query.where('STRPOS(LOWER(director.fullName), LOWER(:search)) > 0', {
        search,
      });
    }
    return query
      .orderBy(`director.${sortBy}`, sortOrder)
      .addOrderBy('director.id', 'ASC')
      .limit(limit)
      .getMany();
  }

  count(): Promise<number> {
    return this.directors.count();
  }

  findById(id: string): Promise<Director | null> {
    return this.directors.findOneBy({ id });
  }

  async allExistForUpdate(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<boolean> {
    if (!ids.length) return true;
    // FOR KEY SHARE не даёт удалить режиссёра до сохранения связи.
    const directors = await manager
      .createQueryBuilder(Director, 'director')
      .select('director.id', 'id')
      .where('director.id IN (:...ids)', { ids })
      .orderBy('director.id')
      .setLock('for_key_share')
      .getRawMany<{ id: string }>();
    return directors.length === ids.length;
  }

  findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Director | null> {
    return manager.findOne(Director, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  save(director: Director, manager: EntityManager): Promise<Director> {
    return manager.save(Director, director);
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Director, id);
  }
}
