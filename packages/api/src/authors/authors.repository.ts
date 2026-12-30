import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import type { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import { Author } from './entities/author.entity';

@Injectable()
export class AuthorsRepository {
  constructor(
    @InjectRepository(Author) private readonly authors: Repository<Author>,
  ) {}

  findAll({
    search,
    sortBy = 'fullName',
    sortOrder = 'ASC',
    limit,
  }: ListAuthorsQueryDto): Promise<Author[]> {
    const query = this.authors.createQueryBuilder('author');
    if (search !== undefined) {
      query.where('STRPOS(LOWER(author.fullName), LOWER(:search)) > 0', {
        search,
      });
    }
    return query
      .orderBy(`author.${sortBy}`, sortOrder)
      .addOrderBy('author.id', 'ASC')
      .limit(limit)
      .getMany();
  }

  count(): Promise<number> {
    return this.authors.count();
  }

  findById(id: string): Promise<Author | null> {
    return this.authors.findOneBy({ id });
  }

  findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Author | null> {
    return manager.findOne(Author, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async findIdsForUpdate(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<string[]> {
    const authors = await manager
      .createQueryBuilder(Author, 'author')
      .select('author.id', 'id')
      .where('author.id = ANY(:ids)', { ids })
      .orderBy('author.id', 'ASC')
      .setLock('for_key_share')
      .getRawMany<Pick<Author, 'id'>>();
    return authors.map(({ id }) => id);
  }

  save(author: Author, manager: EntityManager): Promise<Author> {
    return manager.save(Author, author);
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Author, id);
  }
}
