import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, QueryFailedError, Repository } from 'typeorm';
import type { BookWriteConflict } from './books.types';
import type { ListBooksQueryDto } from './dto/query/list-books-query.dto';
import type { BookStatsDto } from './dto/response/book-stats.dto';
import { Book } from './entities/book.entity';

@Injectable()
export class BooksRepository {
  constructor(
    @InjectRepository(Book) private readonly books: Repository<Book>,
  ) {}

  findAll({
    search,
    authorId,
    sortBy = 'title',
    sortOrder = 'ASC',
    limit,
  }: ListBooksQueryDto): Promise<Book[]> {
    // Сначала ограничиваем выборку книг, затем загружаем всех их соавторов.
    const selection = this.books
      .createQueryBuilder('entry')
      .select('entry.id', 'id');
    if (search !== undefined) {
      selection.andWhere('STRPOS(LOWER(entry.title), LOWER(:search)) > 0', {
        search: search.trim(),
      });
    }
    if (authorId !== undefined) {
      selection.innerJoin(
        'entry.authors',
        'matched',
        'matched.id = :authorId',
        { authorId },
      );
    }
    if (sortBy === 'authors.fullName') {
      selection
        .leftJoin('entry.authors', 'writer')
        .groupBy('entry.id')
        .addSelect(
          sortOrder === 'ASC' ? 'MIN(writer.fullName)' : 'MAX(writer.fullName)',
          'sort_key',
        );
    } else {
      selection.addSelect(`entry.${sortBy}`, 'sort_key');
    }
    if (limit !== undefined) {
      selection
        .orderBy('sort_key', sortOrder)
        .addOrderBy('entry.id', 'ASC')
        .limit(limit);
    }

    return this.books
      .createQueryBuilder('book')
      .innerJoin(`(${selection.getQuery()})`, 'chosen', 'chosen.id = book.id')
      .setParameters(selection.getParameters())
      .leftJoinAndSelect('book.authors', 'author')
      .orderBy('chosen.sort_key', sortOrder)
      .addOrderBy('book.id', 'ASC')
      .addOrderBy('author.fullName', 'ASC')
      .addOrderBy('author.id', 'ASC')
      .getMany();
  }

  async getStats(): Promise<BookStatsDto> {
    const month = "date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')";
    const counts = await this.books
      .createQueryBuilder('book')
      .select('COUNT(*)::integer', 'total')
      .addSelect(
        `COUNT(*) FILTER (WHERE book.createdAt >= ${month}
          AND book.createdAt < ${month} + INTERVAL '1 month')::integer`,
        'thisMonth',
      )
      .getRawOne<BookStatsDto>();
    if (!counts) throw new Error('Не удалось посчитать книги');
    return counts;
  }

  findById(id: string, manager?: EntityManager): Promise<Book | null> {
    const books = manager ? manager.getRepository(Book) : this.books;
    return books
      .createQueryBuilder('book')
      .leftJoinAndSelect('book.authors', 'author')
      .where('book.id = :id', { id })
      .orderBy('author.fullName', 'ASC')
      .addOrderBy('author.id', 'ASC')
      .getOne();
  }

  findByIdForUpdate(id: string, manager: EntityManager): Promise<Book | null> {
    return manager.findOne(Book, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async save(
    book: Book,
    authorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<Book> {
    const isNew = !book.id;
    const saved = await manager.save(Book, book);
    if (authorIds !== undefined) {
      // Повторно проверяем внешним ключом и тех авторов, которые уже были у книги.
      if (!isNew) {
        await manager.query('DELETE FROM "book_authors" WHERE "bookId" = $1', [
          saved.id,
        ]);
      }
      if (authorIds.length) {
        await manager
          .createQueryBuilder()
          .relation(Book, 'authors')
          .of(saved.id)
          .add(authorIds);
      }
    }
    const result = await this.findById(saved.id, manager);
    if (!result) throw new Error('Сохранённая книга не найдена');
    return result;
  }

  async remove(
    id: string,
    manager: EntityManager,
  ): Promise<Pick<Book, 'cover'> | null> {
    // Блокировку, проверку внешних ключей и получение текущей обложки выполняет один DELETE.
    const [rows] = await manager.query<[Pick<Book, 'cover'>[], number]>(
      'DELETE FROM "book" WHERE "id" = $1 RETURNING "cover"',
      [id],
    );
    return rows[0] ?? null;
  }

  // Распознаём только известные ограничения после отката транзакции.
  getWriteConflict(error: unknown): BookWriteConflict | null {
    if (
      !(error instanceof QueryFailedError) ||
      !('code' in error) ||
      error.code !== '23503' ||
      !('constraint' in error)
    ) {
      return null;
    }
    switch (error.constraint) {
      case 'book_authors_authorId_fkey':
        return 'authors_not_found';
      case 'FK_user_books_book':
        return 'book_in_use';
      default:
        return null;
    }
  }

  isCoverUsed(cover: string): Promise<boolean> {
    return this.books.existsBy({ cover });
  }
}
