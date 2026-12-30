import type { BookReferenceErrorCode } from './books.types';

export class BookReferenceError extends Error {
  constructor(
    readonly code: BookReferenceErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export class BookNotFoundError extends Error {
  constructor(id: string) {
    super(`Книга с ID ${id} не найдена`);
  }
}

export class BookInUseError extends Error {}
