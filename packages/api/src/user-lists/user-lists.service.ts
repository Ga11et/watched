import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, In, MoreThanOrEqual, Repository } from 'typeorm';
import { UserRole } from '../users/users.constants';
import { UserBook } from './entities/user-book.entity';
import { UserMovie } from './entities/user-movie.entity';
import { UserSeries } from './entities/user-series.entity';
import { UserGame } from './entities/user-game.entity';
import type { AuthUser } from '../auth/auth.types';
import type { CurrentUserBookDto } from './dto/response/current-user-book.dto';
import type { UserBookEntryDto } from './dto/response/user-book-entry.dto';
import type { CreateUserBookDto } from './dto/create-user-book.dto';
import { CreateUserGameDto } from './dto/create-user-game.dto';
import type { CreateUserMovieDto } from './dto/create-user-movie.dto';
import { CreateUserSeriesDto } from './dto/create-user-series.dto';
import type { UpdateUserBookDto } from './dto/update-user-book.dto';
import { UpdateUserGameDto } from './dto/update-user-game.dto';
import type { UpdateUserMovieDto } from './dto/update-user-movie.dto';
import { UpdateUserSeriesDto } from './dto/update-user-series.dto';
import { Book } from '../books/entities/book.entity';
import { Author } from '../authors/entities/author.entity';
import {
  toUserBookDto,
  toCurrentUserBookDto,
  toUserBookEntryDto,
  toUserGameDto,
  toUserSeriesDto,
} from './user-lists.mapper';
import { UserListsRepository } from './user-lists.repository';
import type { ListsByOwner, UserListCounts } from './user-lists.types';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class UserListsService {
  private readonly booksUploadPath = path.join(
    process.cwd(),
    'uploads',
    'books',
  );

  constructor(
    private readonly lists: UserListsRepository,
    @InjectRepository(UserBook)
    private readonly userBooksRepository: Repository<UserBook>,
    @InjectRepository(UserMovie)
    private readonly userMoviesRepository: Repository<UserMovie>,
    @InjectRepository(UserSeries)
    private readonly userSeriesRepository: Repository<UserSeries>,
    @InjectRepository(UserGame)
    private readonly userGamesRepository: Repository<UserGame>,
    @InjectRepository(Book)
    private readonly booksRepository: Repository<Book>,
    @InjectRepository(Author)
    private readonly authorsRepository: Repository<Author>,
  ) {
    if (!fs.existsSync(this.booksUploadPath)) {
      fs.mkdirSync(this.booksUploadPath, { recursive: true });
    }
  }

  async getCurrentUserBooks(userId: string): Promise<CurrentUserBookDto[]> {
    const entries = await this.userBooksRepository.find({
      where: { userId },
      relations: { book: { authors: true } },
      order: { createdAt: 'DESC' },
    });
    return entries.map(toCurrentUserBookDto);
  }

  async getCurrentUserBook(
    userId: string,
    id: string,
  ): Promise<CurrentUserBookDto> {
    const book = await this.userBooksRepository.findOne({
      where: { userId, id },
      relations: { book: { authors: true } },
    });

    if (!book) {
      throw new NotFoundException('UserBook not found');
    }
    return toCurrentUserBookDto(book);
  }

  async getUserBookStats(
    userId: string,
  ): Promise<{ total: number; thisMonth: number; avgRating: number | null }> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, thisMonth, avgRatingResult] = await Promise.all([
      this.userBooksRepository.count({ where: { userId } }),
      this.userBooksRepository.count({
        where: { userId, readAt: MoreThanOrEqual(startOfMonth) },
      }),
      this.userBooksRepository
        .createQueryBuilder('ub')
        .select('AVG(ub.rating)', 'avgRating')
        .where('ub.userId = :userId', { userId })
        .andWhere('ub.rating IS NOT NULL')
        .getRawMany<{ avgRating: string | null }>(),
    ]);

    const avg = avgRatingResult[0]?.avgRating;

    return {
      total,
      thisMonth,
      avgRating: avg != null ? Math.round(parseFloat(avg)) : null,
    };
  }

  async createCurrentUserBook(
    actor: AuthUser,
    dto: CreateUserBookDto,
    cover?: Express.Multer.File,
  ): Promise<CurrentUserBookDto> {
    this.ensureCanMutate(actor);

    let book = await this.booksRepository.findOne({
      where: { title: dto.title },
    });
    if (!book) {
      let coverPath: string | null = null;

      if (cover) {
        const fileName = `${Date.now()}-${cover.originalname}`;
        const filePath = path.join(this.booksUploadPath, fileName);
        fs.writeFileSync(filePath, cover.buffer);
        coverPath = `/uploads/books/${fileName}`;
      }

      const authors = await this.resolveAuthors(dto.authorIds);

      book = this.booksRepository.create({
        title: dto.title,
        genre: dto.genre,
        pageCount: dto.pageCount,
        publishYear: dto.publishYear,
        cover: coverPath,
        authors,
      });

      book = await this.booksRepository.save(book);
    }

    const entity = this.userBooksRepository.create({
      userId: actor.id,
      bookId: book.id,
      rating: dto.rating ?? null,
      readAt: dto.readAt ? new Date(dto.readAt) : null,
      comment: dto.comment ?? null,
    });

    const saved = await this.userBooksRepository.save(entity);

    const entry = await this.userBooksRepository.findOneOrFail({
      where: { id: saved.id },
      relations: { book: { authors: true } },
    });
    return toCurrentUserBookDto(entry);
  }

  private async resolveAuthors(authorIds?: string[]): Promise<Author[]> {
    if (!authorIds?.length) {
      return [];
    }

    const uniqueIds = [...new Set(authorIds)];
    const authors = await this.authorsRepository.findBy({ id: In(uniqueIds) });

    if (authors.length !== uniqueIds.length) {
      const foundIds = new Set(authors.map((a) => a.id));
      const missingIds = uniqueIds.filter((id) => !foundIds.has(id));

      throw new UnprocessableEntityException({
        message: 'Произошла ошибка при сохранении книги',
        violations: {
          authorIds: `Авторы не найдены: ${missingIds.join(', ')}`,
        },
      });
    }

    return authors;
  }

  async updateCurrentUserBook(
    id: string,
    actor: AuthUser,
    dto: UpdateUserBookDto,
  ): Promise<UserBookEntryDto> {
    this.ensureCanMutate(actor);

    const entity = await this.userBooksRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    if (dto.rating !== undefined) {
      entity.rating = dto.rating;
    }
    if (dto.readAt !== undefined) {
      entity.readAt = dto.readAt ? new Date(dto.readAt) : null;
    }
    if (dto.comment !== undefined) {
      entity.comment = dto.comment;
    }

    return toUserBookEntryDto(await this.userBooksRepository.save(entity));
  }

  async removeCurrentUserBook(
    id: string,
    actor: AuthUser,
  ): Promise<{ id: string }> {
    this.ensureCanMutate(actor);

    const entity = await this.userBooksRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    await this.userBooksRepository.delete(id);

    return { id };
  }

  async getUserMovieStats(
    userId: string,
  ): Promise<{ total: number; thisMonth: number; avgRating: number | null }> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, thisMonth, avgRatingResult] = await Promise.all([
      this.userMoviesRepository.count({ where: { userId } }),
      this.userMoviesRepository.count({
        where: { userId, watchedAt: MoreThanOrEqual(startOfMonth) },
      }),
      this.userMoviesRepository
        .createQueryBuilder('um')
        .select('AVG(um.rating)', 'avgRating')
        .where('um.userId = :userId', { userId })
        .andWhere('um.rating IS NOT NULL')
        .getRawMany<{ avgRating: string | null }>(),
    ]);

    const avg = avgRatingResult[0]?.avgRating;

    return {
      total,
      thisMonth,
      avgRating: avg != null ? Math.round(parseFloat(avg)) : null,
    };
  }

  async createMovieEntry(
    ids: { readonly userId: string; readonly movieId: string },
    dto: CreateUserMovieDto,
    manager: EntityManager,
  ): Promise<UserMovie> {
    const entry = new UserMovie();
    entry.userId = ids.userId;
    entry.movieId = ids.movieId;
    entry.rating = dto.rating ?? null;
    entry.watchedAt = dto.watchedAt ? new Date(dto.watchedAt) : null;
    entry.comment = dto.comment ?? null;
    return this.lists.saveMovie(entry, manager);
  }

  movieConflict(error: unknown): 'duplicate' | 'movie_missing' | null {
    return this.lists.movieConflict(error);
  }

  async updateMovieEntry(
    id: string,
    actor: AuthUser,
    dto: UpdateUserMovieDto,
    manager: EntityManager,
  ): Promise<UserMovie | 'not_found' | 'forbidden'> {
    const entry = await this.lists.findMovie(id, manager);
    if (!entry) return 'not_found';
    if (!this.canAccessResource(actor, entry.userId)) return 'forbidden';

    if (dto.rating !== undefined) entry.rating = dto.rating;
    if (dto.watchedAt !== undefined) {
      entry.watchedAt = dto.watchedAt ? new Date(dto.watchedAt) : null;
    }
    if (dto.comment !== undefined) entry.comment = dto.comment;
    return this.lists.saveMovie(entry, manager);
  }

  async removeCurrentUserMovie(
    id: string,
    actor: AuthUser,
  ): Promise<{ id: string }> {
    this.ensureCanMutate(actor);

    const entity = await this.userMoviesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    await this.userMoviesRepository.delete(id);

    return { id };
  }

  getCurrentUserSeries(userId: string): Promise<UserSeries[]> {
    return this.userSeriesRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async createCurrentUserSeries(
    actor: AuthUser,
    dto: CreateUserSeriesDto,
  ): Promise<UserSeries> {
    this.ensureCanMutate(actor);

    const entity = this.userSeriesRepository.create({
      userId: actor.id,
      rating: dto.rating ?? null,
      watchedAt: dto.watchedAt ? `${Date.parse(dto.watchedAt)}` : null,
      seasonsWatched: dto.seasonsWatched ?? null,
      comment: dto.comment ?? null,
    });

    return this.userSeriesRepository.save(entity);
  }

  async updateCurrentUserSeries(
    id: string,
    actor: AuthUser,
    dto: UpdateUserSeriesDto,
  ): Promise<UserSeries> {
    this.ensureCanMutate(actor);

    const entity = await this.userSeriesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    if (dto.rating !== undefined) {
      entity.rating = dto.rating;
    }
    if (dto.watchedAt !== undefined) {
      entity.watchedAt = dto.watchedAt ? `${Date.parse(dto.watchedAt)}` : null;
    }
    if (dto.seasonsWatched !== undefined) {
      entity.seasonsWatched = dto.seasonsWatched;
    }
    if (dto.comment !== undefined) {
      entity.comment = dto.comment;
    }

    return this.userSeriesRepository.save(entity);
  }

  async removeCurrentUserSeries(
    id: string,
    actor: AuthUser,
  ): Promise<{ id: string }> {
    this.ensureCanMutate(actor);

    const entity = await this.userSeriesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    await this.userSeriesRepository.delete(id);

    return { id };
  }

  getCurrentUserGames(userId: string): Promise<UserGame[]> {
    return this.userGamesRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async createCurrentUserGame(
    actor: AuthUser,
    dto: CreateUserGameDto,
  ): Promise<UserGame> {
    this.ensureCanMutate(actor);

    const entity = this.userGamesRepository.create({
      userId: actor.id,
      rating: dto.rating ?? null,
      playedHours: dto.playedHours ?? null,
      playedAt: dto.playedAt ? `${Date.parse(dto.playedAt)}` : null,
      comment: dto.comment ?? null,
    });

    return this.userGamesRepository.save(entity);
  }

  async updateCurrentUserGame(
    id: string,
    actor: AuthUser,
    dto: UpdateUserGameDto,
  ): Promise<UserGame> {
    this.ensureCanMutate(actor);

    const entity = await this.userGamesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    if (dto.rating !== undefined) {
      entity.rating = dto.rating;
    }
    if (dto.playedHours !== undefined) {
      entity.playedHours = dto.playedHours;
    }
    if (dto.playedAt !== undefined) {
      entity.playedAt = dto.playedAt ? `${Date.parse(dto.playedAt)}` : null;
    }
    if (dto.comment !== undefined) {
      entity.comment = dto.comment;
    }

    return this.userGamesRepository.save(entity);
  }

  async removeCurrentUserGame(
    id: string,
    actor: AuthUser,
  ): Promise<{ id: string }> {
    this.ensureCanMutate(actor);

    const entity = await this.userGamesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Record not found');
    }

    this.ensureCanAccessResource(actor, entity.userId);

    await this.userGamesRepository.delete(id);

    return { id };
  }

  async checkEntryOwner(
    list: keyof UserListCounts,
    ids: { readonly entryId: string; readonly actorId: string },
  ): Promise<void> {
    const owner = await this.lists.findOwnerId(list, ids.entryId);
    if (!owner) throw new NotFoundException('Record not found');
    if (owner !== ids.actorId) throw new ForbiddenException('Access denied');
  }

  findMovieEntry(
    id: string,
    manager: EntityManager,
  ): Promise<UserMovie | null> {
    return this.lists.findMovie(id, manager);
  }

  moviesByOwner(userId: string, manager: EntityManager): Promise<UserMovie[]> {
    return this.lists.moviesByOwner(userId, manager);
  }

  async booksByOwner(
    userId: string,
    manager: EntityManager,
  ): Promise<ListsByOwner['books']> {
    return (await this.lists.booksByOwner(userId, manager)).map(toUserBookDto);
  }

  async seriesByOwner(
    userId: string,
    manager: EntityManager,
  ): Promise<ListsByOwner['series']> {
    return (await this.lists.seriesByOwner(userId, manager)).map(
      toUserSeriesDto,
    );
  }

  async gamesByOwner(
    userId: string,
    manager: EntityManager,
  ): Promise<ListsByOwner['games']> {
    return (await this.lists.gamesByOwner(userId, manager)).map(toUserGameDto);
  }

  private ensureCanMutate(actor: AuthUser): void {
    if (actor.role === UserRole.GUEST) {
      throw new ForbiddenException('Access denied');
    }
  }

  private canAccessResource(actor: AuthUser, resourceUserId: string): boolean {
    return (
      actor.role === UserRole.ADMIN ||
      (actor.role === UserRole.USER && actor.id === resourceUserId)
    );
  }

  private ensureCanAccessResource(
    actor: AuthUser,
    resourceUserId: string,
  ): void {
    if (this.canAccessResource(actor, resourceUserId)) return;
    throw new ForbiddenException('Access denied');
  }
}
