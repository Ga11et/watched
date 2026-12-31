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

  isPhotoInUse(photo: string): Promise<boolean> {
    return this.authors.existsBy({ photo });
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

  save(author: Author, manager: EntityManager): Promise<Author> {
    return manager.save(Author, author);
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Author, id);
  }
}
