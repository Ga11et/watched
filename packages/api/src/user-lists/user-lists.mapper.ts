import {
  toCurrentUserListBookDto,
  toUserListBookDto,
} from '../books/books.mapper';
import { toUserListMovieDto } from '../movies/movies.mapper';
import type { MovieForList } from '../movies/movies.types';
import type { CurrentUserBookDto } from './dto/response/current-user-book.dto';
import type { UserBookEntryDto } from './dto/response/user-book-entry.dto';
import type { UserBookDto } from './dto/response/user-book.dto';
import type { UserGameDto } from './dto/response/user-game.dto';
import type { UserMovieDto } from './dto/response/user-movie.dto';
import type { UserSeriesDto } from './dto/response/user-series.dto';
import type { UserBook } from './entities/user-book.entity';
import type { UserGame } from './entities/user-game.entity';
import type { UserMovie } from './entities/user-movie.entity';
import type { UserSeries } from './entities/user-series.entity';

function entryFields(entry: UserBook | UserMovie | UserSeries | UserGame) {
  return {
    id: entry.id,
    userId: entry.userId,
    rating: entry.rating,
    comment: entry.comment,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

export function toUserMovieDto(
  entry: UserMovie,
  movies: ReadonlyMap<string, MovieForList>,
): UserMovieDto {
  const movie = movies.get(entry.movieId);
  if (!movie) throw new Error('Не загружен фильм для записи списка');
  return {
    ...entryFields(entry),
    watchedAt: entry.watchedAt?.toISOString() ?? null,
    movie: toUserListMovieDto(movie),
  };
}

export function toUserBookEntryDto(entry: UserBook): UserBookEntryDto {
  return {
    ...entryFields(entry),
    bookId: entry.bookId,
    readAt: entry.readAt?.toISOString() ?? null,
  };
}

export function toUserBookDto(entry: UserBook): UserBookDto {
  if (!entry.book) throw new Error('Не загружена книга для записи списка');
  return {
    ...toUserBookEntryDto(entry),
    book: toUserListBookDto(entry.book),
  };
}

export function toCurrentUserBookDto(entry: UserBook): CurrentUserBookDto {
  if (!entry.book) throw new Error('Не загружена книга для записи списка');
  return {
    ...toUserBookEntryDto(entry),
    book: toCurrentUserListBookDto(entry.book),
  };
}

export function toUserSeriesDto(entry: UserSeries): UserSeriesDto {
  return {
    ...entryFields(entry),
    seriesId: entry.seriesId,
    watchedAt: entry.watchedAt,
    seasonsWatched: entry.seasonsWatched,
  };
}

export function toUserGameDto(entry: UserGame): UserGameDto {
  return {
    ...entryFields(entry),
    gameId: entry.gameId,
    playedAt: entry.playedAt,
    playedHours: entry.playedHours,
  };
}
