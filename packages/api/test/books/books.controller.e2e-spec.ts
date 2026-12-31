import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import { Author } from '../../src/authors/entities/author.entity';
import { Book } from '../../src/books/entities/book.entity';
import { MediaFile } from '../../src/files/entities/media-file.entity';
import { UserBook } from '../../src/user-lists/entities/user-book.entity';
import { User } from '../../src/users/entities/user.entity';
import { UserRole } from '../../src/users/users.constants';
import {
  type Actor,
  type Actors,
  createActor,
  createActors,
  expiredToken,
  MISSING_ID,
  PNG_IMAGE,
  startApi,
  type TestApi,
} from '../support/api';

interface AuthorBody {
  id: string;
  fullName: string;
  photo: string | null;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

interface BookBody {
  id: string;
  title: string;
  genre: string | null;
  publishYear: number | null;
  pageCount: number | null;
  cover: string | null;
  authors: AuthorBody[];
  createdAt: string;
  updatedAt: string;
}

const past = '2000-01-01T12:00:00.000Z';
const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);
const uuid: unknown = expect.stringMatching(
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
);
const emptyFields = {
  genre: null,
  publishYear: null,
  pageCount: null,
  cover: null,
  authors: [],
};

function book(title: string, fields: Partial<BookBody> = {}): BookBody {
  return {
    id: randomUUID(),
    title,
    ...emptyFields,
    createdAt: past,
    updatedAt: past,
    ...fields,
  };
}

function dates(record: BookBody | AuthorBody) {
  return {
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id.localeCompare(b.id);
}

function notFound(id: string) {
  return {
    status: 404,
    message: `Книга с ID ${id} не найдена`,
    violations: {},
  };
}

function validation(field: string, message: string) {
  return { status: 422, message, violations: { [field]: message } };
}

describe('BooksController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactive: Actor;
  let deleted: Actor;
  let promoted: Actor;
  let demoted: Actor;
  let unknownRole: Actor;

  const frank: AuthorBody = {
    id: randomUUID(),
    fullName: 'Frank Herbert',
    photo: null,
    comment: 'Автор цикла',
    createdAt: past,
    updatedAt: past,
  };
  const brian = {
    ...frank,
    id: randomUUID(),
    fullName: 'Brian Herbert',
    comment: null,
  };
  const kevin = { ...brian, id: randomUUID(), fullName: 'Kevin J. Anderson' };
  const dune = book('Dune', {
    genre: 'Фантастика',
    publishYear: 1965,
    pageCount: 412,
    authors: [frank],
  });
  const messiah = book('Dune Messiah', { publishYear: 1969, authors: [frank] });
  const children = book('Children of Dune', {
    publishYear: 1976,
    authors: [frank],
  });
  const emperor = book('God Emperor of Dune', {
    publishYear: 1981,
    authors: [frank],
  });
  const heretics = book('Heretics of Dune', {
    publishYear: 1984,
    authors: [frank],
  });
  const chapterhouse = book('Chapterhouse: Dune', {
    publishYear: 1985,
    authors: [frank],
  });
  const cycle = [dune, messiah, children, emperor, heretics, chapterhouse];
  const now = new Date().toISOString();
  const biography = book('Dreamer of Dune', {
    authors: [brian],
    publishYear: 2003,
    createdAt: now,
    updatedAt: now,
  });
  const otherNovel = book('The White Plague', {
    authors: [frank],
    updatedAt: now,
  });
  const matches = [...cycle, biography];
  const date = new Date(now);
  const monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
  const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1);
  const boundaries = [monthStart - 1, monthStart, nextMonth - 1, nextMonth].map(
    (time) =>
      book(`Книга на границе месяца ${time}`, {
        createdAt: new Date(time).toISOString(),
      }),
  );
  const joint = book('Collaboration A', { authors: [brian, kevin] });
  const solo = book('Collaboration B', { authors: [kevin] });
  const illustrated = book('Иллюстрированное издание', { authors: [brian] });
  const editRollback = book('Откат изменения', { authors: [brian] });
  const otherReferences = [
    {
      stage: 'DELETE',
      mode: 'NOT DEFERRABLE',
      original: book('Отказ в удалении', { authors: [brian] }),
    },
    {
      stage: 'COMMIT',
      mode: 'DEFERRABLE INITIALLY DEFERRED',
      original: book('Откат удаления', { authors: [brian] }),
    },
  ];
  const coverFailure = book('Нет оригинала');
  const deniedCover = book('Нет доступа к обложке', { authors: [brian] });
  const missingAuthor = book('Несуществующий соавтор', { authors: [brian] });
  const concurrentEdit = book('Параллельное изменение');
  const multipartEdit = book('Многочастная форма');
  const legacyEdit = book('Прежний PUT');
  const arrayEdit = book('Массив вместо объекта');
  const removable = book('Книга без читателей', { authors: [brian] });
  const inactiveBook = book('Книга неактивного владельца', {
    authors: [brian],
  });
  const inactiveEntryId = randomUUID();
  const lastReader = book('Последний читатель', { authors: [brian] });
  const lastEntryId = randomUUID();
  const coverUrl = `/uploads/books/books-${randomUUID()}.png`;
  const readersUrl = `/uploads/books/books-${randomUUID()}.png`;
  const legacyUrl = `/uploads/books/books-${randomUUID()}.png`;
  const fixtureCovers = [coverUrl, readersUrl, legacyUrl];
  const singleReader = book('Книга одного читателя', {
    cover: coverUrl,
    authors: [brian],
  });
  const singleEntryId = randomUUID();
  const shared = book('Книга двух читателей', {
    authors: [brian],
    cover: readersUrl,
  });
  const sharedCover = book('Старая общая обложка', { cover: legacyUrl });
  const keepCover = book('Книга с той же обложкой', { cover: legacyUrl });
  const adminEntryId = randomUUID();
  const userEntryId = randomUUID();

  const readers = [
    { name: 'гостя', actor: () => actors.guest },
    { name: 'пользователя', actor: () => actors.user },
    { name: 'администратора', actor: () => actors.admin },
  ];
  const rejectedSessions = [
    {
      reason: 'по токену неактивной учётной записи',
      authorize: (test: request.Test) =>
        test.auth(inactive.token, { type: 'bearer' }),
      error: {
        status: 401,
        message: 'User not found or inactive',
        violations: {},
      },
    },
    {
      reason: 'по токену удалённой учётной записи',
      authorize: (test: request.Test) =>
        test.auth(deleted.token, { type: 'bearer' }),
      error: {
        status: 401,
        message: 'User not found or inactive',
        violations: {},
      },
    },
    {
      reason: 'без токена',
      authorize: (test: request.Test) => test,
      error: {
        status: 401,
        message: 'Authorization token required',
        violations: {},
      },
    },
    {
      reason: 'с невалидным токеном',
      authorize: (test: request.Test) =>
        test.auth('invalid-token', { type: 'bearer' }),
      error: { status: 401, message: 'Invalid token', violations: {} },
    },
    {
      reason: 'с просроченным токеном',
      authorize: (test: request.Test) =>
        test.auth(expiredToken(actors.admin), { type: 'bearer' }),
      error: { status: 401, message: 'Token expired', violations: {} },
    },
  ];
  const forbidden = {
    status: 403,
    message: 'Admin access required',
    violations: {},
  };
  const rejectedWrites = [
    ...rejectedSessions,
    {
      reason: 'после отзыва прав администратора',
      authorize: (test: request.Test) =>
        test.auth(demoted.token, { type: 'bearer' }),
      error: forbidden,
    },
    {
      reason: 'пользователю',
      authorize: (test: request.Test) =>
        test.auth(actors.user.token, { type: 'bearer' }),
      error: forbidden,
    },
    {
      reason: 'гостю',
      authorize: (test: request.Test) =>
        test.auth(actors.guest.token, { type: 'bearer' }),
      error: forbidden,
    },
  ].map((row) => ({
    ...row,
    forUpdate: book(`Защита от изменения ${row.reason}`),
    forDelete: book(`Защита от удаления ${row.reason}`),
  }));

  const unavailable = validation('coverId', 'Обложка недоступна');
  const unavailableAuthors = {
    status: 422,
    message: 'Произошла ошибка при сохранении книги',
    violations: { authorIds: 'Один или несколько авторов не найдены' },
  };
  const internalError = {
    status: 500,
    message: 'Internal server error',
    violations: {},
  };
  const invalidFields = [
    ...['', '   '].map((title) => ({
      reason: `название ${JSON.stringify(title)}`,
      fields: { title },
      error: validation('title', 'Название не может быть пустым'),
    })),
    {
      reason: 'null вместо названия',
      fields: { title: null },
      error: validation('title', 'title must be a string'),
    },
    {
      reason: 'нестроковый жанр',
      fields: { genre: 123 },
      error: validation('genre', 'genre must be a string'),
    },
    {
      reason: 'дробное число страниц',
      fields: { pageCount: 2.5 },
      error: validation('pageCount', 'pageCount must be an integer number'),
    },
    {
      reason: 'отрицательное число страниц',
      fields: { pageCount: -1 },
      error: validation('pageCount', 'pageCount must not be less than 0'),
    },
    {
      reason: 'строковый год',
      fields: { publishYear: '2021' },
      error: validation('publishYear', 'publishYear must be an integer number'),
    },
    {
      reason: 'слишком большой год',
      fields: { publishYear: 2147483648 },
      error: validation(
        'publishYear',
        'publishYear must not be greater than 2147483647',
      ),
    },
    ...['id', 'createdAt', 'updatedAt', 'authors', 'removeCover', 'cover'].map(
      (field) => ({
        reason: `поле ${field}`,
        fields: { [field]: field === 'cover' ? coverUrl : true },
        error: validation(field, `property ${field} should not exist`),
      }),
    ),
    {
      reason: 'путь вместо идентификатора обложки',
      fields: { coverId: coverUrl },
      error: validation('coverId', 'coverId must be a UUID'),
    },
    {
      reason: 'отсутствующую загрузку',
      fields: { coverId: MISSING_ID },
      error: unavailable,
    },
    ...[null, frank.id].map((authorIds) => ({
      reason: `authorIds без массива ${JSON.stringify(authorIds)}`,
      fields: { authorIds },
      error: validation('authorIds', 'authorIds must be an array'),
    })),
    {
      reason: 'одинаковые UUID авторов в разном регистре',
      fields: { authorIds: [frank.id, frank.id.toUpperCase()] },
      error: validation('authorIds', "All authorIds's elements must be unique"),
    },
    {
      reason: 'нестроковое название',
      fields: { title: 23 },
      error: validation('title', 'title must be a string'),
    },
    {
      reason: 'неизвестное поле',
      fields: { extra: 'лишнее' },
      error: validation('extra', 'property extra should not exist'),
    },
    {
      reason: 'личный комментарий в карточке каталога',
      fields: { comment: 'Личный отзыв' },
      error: validation('comment', 'property comment should not exist'),
    },
    {
      reason: 'повторяющийся идентификатор автора',
      fields: { authorIds: [frank.id, frank.id] },
      error: validation('authorIds', "All authorIds's elements must be unique"),
    },
    {
      reason: 'некорректный UUID автора',
      fields: { authorIds: ['not-a-uuid'] },
      error: validation('authorIds', 'each value in authorIds must be a UUID'),
    },
    {
      reason: 'отсутствующего автора среди существующих',
      fields: { authorIds: [frank.id, MISSING_ID] },
      error: unavailableAuthors,
    },
  ];
  const invalidUpdates = invalidFields.map((row) => ({
    ...row,
    original: book(`До изменения: ${row.reason}`, { authors: [brian] }),
  }));

  const updates = [
    {
      result: 'обновляет updatedAt для пустого объекта',
      original: book('Пустой объект', { authors: [brian] }),
      fields: {},
      expected: {},
    },
    {
      result: 'обновляет updatedAt при прежних значениях',
      original: book('Прежние значения', { pageCount: 0 }),
      fields: { title: 'Прежние значения', pageCount: 0, coverId: null },
      expected: {},
    },
    {
      result: 'очищает жанр и число страниц и сохраняет нулевой год',
      original: book('Очистка', { genre: 'Поэзия', pageCount: 24 }),
      fields: { genre: null, pageCount: null, publishYear: 0 },
      expected: { genre: null, pageCount: null, publishYear: 0 },
    },
    {
      result: 'заменяет часть соавторов и сохраняет остальные связи',
      original: book('Замена соавтора', { authors: [brian, kevin] }),
      fields: { authorIds: [kevin.id.toUpperCase(), frank.id] },
      expected: { authors: [frank, kevin] },
    },
    {
      result: 'меняет только название при частичном обновлении',
      original: book('Прежнее название', {
        authors: [brian],
        genre: 'Роман',
        pageCount: 234,
        publishYear: 1999,
      }),
      fields: { title: 'Новое название' },
      expected: { title: 'Новое название' },
    },
    {
      result: 'заменяет прежнего автора указанным',
      original: book('Новый автор', { authors: [brian] }),
      fields: { authorIds: [kevin.id] },
      expected: { authors: [kevin] },
    },
    {
      result: 'снимает все связи с авторами при пустом массиве',
      original: book('Без авторов', { authors: [brian, kevin] }),
      fields: { authorIds: [] },
      expected: { authors: [] },
    },
    {
      result: 'сохраняет нулевое число страниц и очищает год при null',
      original: book('Без года', { pageCount: 190, publishYear: 2011 }),
      fields: { pageCount: 0, publishYear: null },
      expected: { pageCount: 0, publishYear: null },
    },
  ];

  const fixtures = [
    ...matches,
    otherNovel,
    ...boundaries,
    joint,
    solo,
    editRollback,
    ...otherReferences.map(({ original }) => original),
    coverFailure,
    deniedCover,
    missingAuthor,
    concurrentEdit,
    multipartEdit,
    legacyEdit,
    arrayEdit,
    inactiveBook,
    lastReader,
    sharedCover,
    keepCover,
    illustrated,
    removable,
    singleReader,
    shared,
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
    ...updates.map(({ original }) => original),
  ];

  async function saveBooks(books: BookBody[]) {
    await api.db.getRepository(Book).save(
      books.map((item) => ({
        ...item,
        ...dates(item),
        authors: item.authors.map(({ id }) => ({ id })),
      })),
    );
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    inactive = await createActor(api, { username: 'inactive' });
    deleted = await createActor(api, { username: 'deleted' });
    promoted = await createActor(api, { username: 'promoted' });
    unknownRole = await createActor(api, { username: 'unknown_role' });
    demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });

    const users = api.db.getRepository(User);
    await users.update(inactive.id, { isActive: false });
    await users.delete(deleted.id);
    await users.update(promoted.id, { role: UserRole.ADMIN });
    await users.update(demoted.id, { role: UserRole.USER });
    await api.db.query('UPDATE "user" SET role = $1 WHERE id = $2', [
      'UNKNOWN',
      unknownRole.id,
    ]);

    await api.db.getRepository(Author).save(
      [frank, brian, kevin].map((author) => ({
        ...author,
        ...dates(author),
      })),
    );
    await saveBooks(fixtures);
    await mkdir('uploads/books', { recursive: true });
    for (const url of fixtureCovers) {
      await writeFile(join(process.cwd(), url), PNG_IMAGE, { flag: 'wx' });
    }
    await api.db.getRepository(UserBook).insert([
      {
        id: inactiveEntryId,
        userId: inactive.id,
        bookId: inactiveBook.id,
        rating: 0,
        comment: 'Сохранить у неактивного пользователя',
      },
      {
        id: lastEntryId,
        userId: actors.user.id,
        bookId: lastReader.id,
      },
      {
        id: singleEntryId,
        userId: actors.user.id,
        bookId: singleReader.id,
        rating: 0,
        comment: 'Личная заметка',
      },
      {
        id: adminEntryId,
        userId: actors.admin.id,
        bookId: shared.id,
        rating: 80,
      },
      {
        id: userEntryId,
        userId: actors.user.id,
        bookId: shared.id,
        rating: 60,
      },
    ]);
  });

  afterAll(async () => {
    for (const url of fixtureCovers) {
      await rm(join(process.cwd(), url), { force: true });
    }
    await api?.close();
  });

  function readBook(id: string) {
    return request(api.server)
      .get(`/books/${id}`)
      .auth(actors.guest.token, { type: 'bearer' });
  }

  function editBook(id: string) {
    return request(api.server)
      .patch(`/books/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function uploadCover(actor = actors.admin, filename = 'cover.png') {
    const response = await request(api.server)
      .post('/files')
      .auth(actor.token, { type: 'bearer' })
      .attach('file', PNG_IMAGE, filename)
      .expect(201);
    const { id } = response.body as { id: string };
    const { path } = await api.db
      .getRepository(MediaFile)
      .findOneByOrFail({ id });
    return { id, path };
  }

  function publicCover(body: unknown): string {
    const { cover } = body as BookBody;
    if (!cover) throw new Error('В ответе нет обложки');
    expect(cover).toMatch(/^\/uploads\/books\/[a-f0-9-]{36}\.png$/);
    return cover;
  }

  async function publishedCovers() {
    // Устаревший POST /user-books в параллельном файле использует другие имена.
    const files = await readdir('uploads/books');
    return new Set(files.filter((file) => /^[a-f0-9-]{36}\.png$/.test(file)));
  }

  async function rejectDuplicateTitleAtCommit(write: () => Promise<void>) {
    await api.db.query(`ALTER TABLE "book" ADD CONSTRAINT test_reject_book_write
      UNIQUE ("title") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await write();
    } finally {
      await api.db.query(
        'ALTER TABLE "book" DROP CONSTRAINT test_reject_book_write',
      );
    }
  }

  function checkReadAccess(path: string) {
    it('отказывает по токену с неизвестной текущей ролью', async () => {
      await request(api.server)
        .get(path)
        .auth(unknownRole.token, { type: 'bearer' })
        .expect(403, { status: 403, message: 'Access denied', violations: {} });
    });

    it.each(rejectedSessions)(
      'отказывает в чтении $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).get(path)).expect(
          error.status,
          error,
        );
      },
    );
  }

  function expectBooks(actual: BookBody[], expected: BookBody[]) {
    expect(actual.toSorted(byId)).toEqual(expected.toSorted(byId));
  }

  describe('Миграции каталога книг', () => {
    it('убирают только комментарий книги, сохраняя комментарии читателя и автора', async () => {
      const runner = api.db.createQueryRunner();
      try {
        expect(await runner.hasColumn('book', 'comment')).toBe(false);
        expect(await runner.hasColumn('author', 'comment')).toBe(true);
        expect(await runner.hasColumn('user_books', 'comment')).toBe(true);
      } finally {
        await runner.release();
      }
    });

    it('защищают привязку личной записи к книге от каскадного удаления', async () => {
      const runner = api.db.createQueryRunner();
      try {
        const table = await runner.getTable('user_books');
        const relation = table?.foreignKeys.find((key) =>
          key.columnNames.includes('bookId'),
        );
        expect(relation).toMatchObject({
          name: 'FK_user_books_book',
          referencedTableName: 'book',
          onDelete: 'RESTRICT',
        });
      } finally {
        await runner.release();
      }
    });
  });

  describe('OpenAPI книг', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const bookRef = { $ref: '#/components/schemas/BookDto' };
    const statsRef = { $ref: '#/components/schemas/BookStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает поиск, сортировку и лимит на единственном маршруте списка', () => {
      expect(document.paths['/books/search']).toBeUndefined();
      expect(document.paths['/books']?.get?.parameters).toMatchObject([
        {
          name: 'search',
          in: 'query',
          required: false,
          schema: { type: 'string', pattern: '\\S' },
        },
        {
          name: 'sortBy',
          in: 'query',
          required: false,
          schema: {
            enum: [
              'title',
              'genre',
              'publishYear',
              'createdAt',
              'authors.fullName',
            ],
            default: 'title',
          },
        },
        {
          name: 'sortOrder',
          in: 'query',
          required: false,
          schema: { enum: ['ASC', 'DESC'], default: 'ASC' },
        },
        {
          name: 'limit',
          in: 'query',
          required: false,
          schema: {
            type: 'integer',
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
          },
        },
        {
          name: 'authorId',
          in: 'query',
          required: false,
          schema: { type: 'string', format: 'uuid', pattern: uuidV4Pattern },
        },
      ]);
    });

    it.each([
      { method: 'post', path: '/books', dto: 'CreateBookDto' },
      { method: 'patch', path: '/books/{id}', dto: 'UpdateBookDto' },
    ] as const)(
      'описывает обязательность и допустимость null в $dto',
      ({ method, path, dto }) => {
        expect(document.paths[path]?.[method]?.requestBody).toEqual({
          required: true,
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${dto}` },
            },
          },
        });
        const schema = document.components?.schemas?.[dto];
        expect(schema).toHaveProperty('additionalProperties', false);
        if (method === 'post') {
          expect(schema).toHaveProperty('required', ['title']);
        } else {
          expect(schema).not.toHaveProperty('required');
        }
        expect(schema).toMatchObject({
          properties: {
            title: { type: 'string', pattern: '\\S' },
            genre: { type: 'string', nullable: true },
            pageCount: {
              type: 'integer',
              minimum: 0,
              maximum: 2147483647,
              nullable: true,
            },
            publishYear: {
              type: 'integer',
              minimum: 0,
              maximum: 2147483647,
              nullable: true,
            },
            authorIds: {
              type: 'array',
              uniqueItems: true,
              items: {
                type: 'string',
                format: 'uuid',
                pattern: uuidV4Pattern,
              },
            },
            coverId: {
              type: 'string',
              format: 'uuid',
              nullable: true,
              pattern: uuidV4Pattern,
            },
          },
        });
        expect(schema).not.toHaveProperty('properties.title.nullable', true);
        expect(schema).not.toHaveProperty(
          'properties.authorIds.nullable',
          true,
        );
        for (const field of [
          'comment',
          'authors',
          'cover',
          'removeCover',
          'id',
          'updatedAt',
          'createdAt',
        ]) {
          expect(schema).not.toHaveProperty(`properties.${field}`);
        }
      },
    );

    it.each([
      {
        method: 'get',
        path: '/books',
        status: 200,
        schema: { type: 'array', items: bookRef },
        errors: [403, 422],
      },
      {
        method: 'get',
        path: '/books/stats',
        status: 200,
        schema: statsRef,
        errors: [403],
      },
      {
        method: 'get',
        path: '/books/{id}',
        status: 200,
        schema: bookRef,
        errors: [403, 404],
      },
      {
        method: 'post',
        path: '/books',
        status: 201,
        schema: bookRef,
        errors: [400, 403, 415, 422],
      },
      {
        method: 'patch',
        path: '/books/{id}',
        status: 200,
        schema: bookRef,
        errors: [400, 403, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/books/{id}',
        status: 204,
        schema: null,
        errors: [403, 404, 409],
      },
    ] as const)(
      'описывает Bearer, статус $status и схемы ответов $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path === '/books/{id}') {
          expect(operation?.parameters).toMatchObject([
            {
              name: 'id',
              in: 'path',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
          ]);
        }
        const responses = operation?.responses;
        const success = responses?.[status];
        if (schema) {
          expect(success).toHaveProperty('content', {
            'application/json': { schema },
          });
        } else {
          expect(success).toBeDefined();
          expect(success).not.toHaveProperty('content');
          expect(responses?.[200]).toBeUndefined();
        }
        for (const code of [401, ...errors, 500]) {
          expect(responses?.[code]).toHaveProperty('content', {
            'application/json': { schema: errorRef },
          });
        }
      },
    );

    it('описывает полную карточку со всеми авторами и без комментария книги', () => {
      const properties = {
        id: { type: 'string', format: 'uuid' },
        title: { type: 'string' },
        genre: { type: 'string', nullable: true },
        pageCount: { type: 'integer', nullable: true },
        publishYear: { type: 'integer', nullable: true },
        cover: { type: 'string', nullable: true },
        authors: {
          type: 'array',
          items: { $ref: '#/components/schemas/BookAuthorDto' },
        },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
      };
      const schema = document.components?.schemas?.BookDto;
      expect(schema).toMatchObject({
        properties,
        required: Object.keys(properties),
      });
      expect(schema).not.toHaveProperty('properties.comment');
      expect(schema).not.toHaveProperty('properties.coverId');
      expect(schema).not.toHaveProperty('properties.authorIds');
      expect(document.components?.schemas?.BookAuthorDto).toMatchObject({
        properties: { comment: { type: 'string', nullable: true } },
      });
    });

    it('содержит только два обязательных счётчика каталога', () => {
      const schema = document.components?.schemas?.BookStatsDto;
      expect(schema).toMatchObject({
        required: ['total', 'thisMonth'],
        properties: {
          total: { type: 'integer', minimum: 0 },
          thisMonth: { type: 'integer', minimum: 0 },
        },
      });
      if (!schema || !('properties' in schema))
        throw new Error('Нет схемы статистики книг');
      expect(Object.keys(schema.properties ?? {})).toEqual([
        'total',
        'thisMonth',
      ]);
    });

    it('исключает PUT из контракта', () => {
      expect(document.paths['/books/{id}']?.put).toBeUndefined();
    });
  });

  describe('GET /books', () => {
    checkReadAccess('/books');

    it.each(readers)('возвращает весь каталог для $name', async ({ actor }) => {
      const response = await request(api.server)
        .get('/books')
        .auth(actor().token, { type: 'bearer' })
        .expect(200);
      const books = response.body as BookBody[];
      expectBooks(books, fixtures);
    });

    it.each([
      {
        filter: 'по полному названию',
        query: { search: 'Dune Messiah' },
        expected: [messiah],
      },
      {
        filter: 'по фрагменту названия',
        query: { search: 'of Dune' },
        expected: [children, emperor, heretics, biography],
      },
      {
        filter: 'по автору',
        query: { authorId: frank.id },
        expected: [...cycle, otherNovel],
      },
      {
        filter: 'по пересечению автора и названия',
        query: { search: 'Dune', authorId: frank.id },
        expected: cycle,
      },
      {
        filter: 'по отсутствующему автору',
        query: { authorId: MISSING_ID },
        expected: [],
      },
      {
        filter: 'при отсутствии совпадений',
        query: { search: 'No such title' },
        expected: [],
      },
      {
        filter: 'по соавтору с лимитом',
        query: { search: 'Collaboration', authorId: kevin.id, limit: 1 },
        expected: [joint],
      },
      ...['%', '_'].map((search) => ({
        filter: `при буквальном поиске ${search}`,
        query: { search },
        expected: [],
      })),
    ])('возвращает точный набор книг $filter', async ({ query, expected }) => {
      const response = await request(api.server)
        .get('/books')
        .query(query)
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200);
      expectBooks(response.body as BookBody[], expected);
    });

    it.each([
      {
        order: 'названию',
        query: { sortBy: 'title', sortOrder: 'ASC', limit: 5 },
        expected: [chapterhouse, children, biography, dune, messiah],
      },
      {
        order: 'году издания в обратном порядке',
        query: { sortBy: 'publishYear', sortOrder: 'DESC', limit: 3 },
        expected: [biography, chapterhouse, heretics],
      },
      {
        order: 'дате добавления в обратном порядке',
        query: { sortBy: 'createdAt', sortOrder: 'DESC', limit: 1 },
        expected: [biography],
      },
      {
        order: 'жанру',
        query: { sortBy: 'genre', limit: 1 },
        expected: [dune],
      },
      {
        order: 'имени автора',
        query: { sortBy: 'authors.fullName', limit: 1 },
        expected: [biography],
      },
    ])(
      'сортирует найденные книги по $order до применения лимита',
      async ({ query, expected }) => {
        await request(api.server)
          .get('/books')
          .query({ search: 'Dune', ...query })
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, expected);
      },
    );

    it('по умолчанию сортирует книги по названию', async () => {
      await request(api.server)
        .get('/books')
        .auth(actors.guest.token, { type: 'bearer' })
        .query({ search: 'Dune' })
        .expect(200, [
          chapterhouse,
          children,
          biography,
          dune,
          messiah,
          emperor,
          heretics,
        ]);
    });

    it('при совпадении ключа сортировки применяет лимит после упорядочивания по ID', async () => {
      await request(api.server)
        .get('/books')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Dune', sortBy: 'createdAt', limit: 4 })
        .expect(200, cycle.toSorted(byId).slice(0, 4));
    });

    it.each([
      { sortOrder: 'ASC', expected: [joint, solo] },
      { sortOrder: 'DESC', expected: [joint, solo].toSorted(byId) },
    ])(
      'считает книги, включая всех соавторов, при сортировке по авторам $sortOrder',
      async ({ sortOrder, expected }) => {
        await request(api.server)
          .get('/books')
          .auth(actors.user.token, { type: 'bearer' })
          .query({
            search: 'Collaboration',
            sortBy: 'authors.fullName',
            sortOrder,
            limit: 2,
          })
          .expect(200, expected);
      },
    );

    it.each([
      {
        query: { limit: '0' },
        error: validation('limit', 'limit must not be less than 1'),
      },
      ...['-1', 'abc', '1abc', '2.5', '1e2', '', ['1', '2']].map((limit) => ({
        query: { limit },
        error: validation('limit', 'limit must be an integer number'),
      })),
      {
        query: { limit: '9007199254740992' },
        error: validation(
          'limit',
          'limit must not be greater than 9007199254740991',
        ),
      },
      {
        query: { sortBy: 'unknown' },
        error: validation(
          'sortBy',
          'sortBy must be one of the following values: title, genre, publishYear, createdAt, authors.fullName',
        ),
      },
      {
        query: { sortOrder: 'desc' },
        error: validation(
          'sortOrder',
          'sortOrder must be one of the following values: ASC, DESC',
        ),
      },
      ...['not-a-uuid', [brian.id, kevin.id]].map((authorId) => ({
        query: { authorId },
        error: validation('authorId', 'authorId must be a UUID'),
      })),
      {
        query: { sortBy: ['title', 'genre'] },
        error: validation(
          'sortBy',
          'sortBy must be one of the following values: title, genre, publishYear, createdAt, authors.fullName',
        ),
      },
      {
        query: { sortOrder: ['ASC', 'DESC'] },
        error: validation(
          'sortOrder',
          'sortOrder must be one of the following values: ASC, DESC',
        ),
      },
      {
        query: { q: 'Writer' },
        error: validation('q', 'property q should not exist'),
      },
      {
        query: { search: ['Neil', 'Terry'] },
        error: validation('search', 'search must be a string'),
      },
      {
        query: { search: '   ' },
        error: validation('search', 'Строка поиска не может быть пустой'),
      },
    ])('отклоняет недопустимые параметры $query', async ({ query, error }) => {
      await request(api.server)
        .get('/books')
        .auth(actors.user.token, { type: 'bearer' })
        .query(query)
        .expect(422, error);
    });

    it('возвращает ошибки всех неверных параметров', async () => {
      await request(api.server)
        .get('/books')
        .auth(actors.admin.token, { type: 'bearer' })
        .query({ search: '', limit: '0' })
        .expect(422, {
          status: 422,
          message: 'Строка поиска не может быть пустой',
          violations: {
            search: 'Строка поиска не может быть пустой',
            limit: 'limit must not be less than 1',
          },
        });
    });
  });

  describe('GET /books?search=…', () => {
    checkReadAccess('/books?search=Dune');

    it.each(readers)(
      'для $name игнорирует регистр и пробелы по краям запроса',
      async ({ actor }) => {
        const response = await request(api.server)
          .get('/books')
          .query({ search: '  dUnE  ' })
          .auth(actor().token, { type: 'bearer' })
          .expect(200);
        expectBooks(response.body as BookBody[], matches);
      },
    );
  });

  describe('GET /books/stats', () => {
    checkReadAccess('/books/stats');

    it.each(readers)(
      'для $name считает все книги и добавленные за текущий месяц',
      async ({ actor }) => {
        await request(api.server)
          .get('/books/stats')
          .auth(actor().token, { type: 'bearer' })
          .expect(200, { total: fixtures.length, thisMonth: 3 });
      },
    );
  });

  describe('GET /books/:id', () => {
    checkReadAccess(`/books/${dune.id}`);

    it.each(readers)(
      'возвращает карточку с автором для $name',
      async ({ actor }) => {
        await request(api.server)
          .get(`/books/${dune.id}`)
          .auth(actor().token, { type: 'bearer' })
          .expect(200, dune);
      },
    );

    it.each([MISSING_ID, 'not-a-uuid'])(
      'сообщает об отсутствии книги с ID %s',
      async (id) => {
        await readBook(id).expect(404, notFound(id));
      },
    );
  });

  describe('POST /books', () => {
    const title = 'Hunters of Dune';

    function create(fields: object) {
      return request(api.server)
        .post('/books')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ title, ...fields });
    }

    function findCreated() {
      return request(api.server)
        .get('/books')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: title });
    }

    afterEach(async () => {
      const books = api.db.getRepository(Book);
      const created = await books.findBy({ title });
      await books.delete({ title });
      for (const { cover } of created) {
        if (cover?.startsWith('/uploads/books/')) {
          await rm(join(process.cwd(), cover), { force: true });
        }
      }
    });

    it.each(rejectedWrites)(
      'отказывает в создании $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/books'))
          .send({ title })
          .expect(error.status, error);
        await findCreated().expect(200, []);
      },
    );

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/books')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, forbidden);
    });

    it.each([
      { role: 'guest', status: 403, message: 'Admin access required' },
      { role: 'user', status: 403, message: 'Admin access required' },
      { role: 'admin', status: 415, message: 'Ожидается application/json' },
    ] as const)(
      'отказывает в создании из multipart для $role до обработки файла',
      async ({ role, status, message }) => {
        await request(api.server)
          .post('/books')
          .auth(actors[role].token, { type: 'bearer' })
          .field('title', title)
          .attach('cover', PNG_IMAGE, 'cover.png')
          .expect(status, { status, message, violations: {} });
        await findCreated().expect(200, []);
      },
    );

    it('принимает null для необязательных полей и пустой список авторов', async () => {
      const created = await create({
        genre: null,
        pageCount: null,
        publishYear: null,
        coverId: null,
        authorIds: [],
      }).expect(201);
      expect(created.body).toEqual({
        ...emptyFields,
        id: uuid,
        title,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });

    it('возвращает только первое нарушение каждого неверного поля', async () => {
      await create({ title: 5, pageCount: '42' }).expect(422, {
        status: 422,
        message: 'title must be a string',
        violations: {
          title: 'title must be a string',
          pageCount: 'pageCount must be an integer number',
        },
      });
    });

    it('публикует обложку только после привязки и удаляет оригинал', async () => {
      const upload = await uploadCover();
      await request(api.server).get(`/files/${upload.id}`).expect(404);
      await request(api.server).get(`/${upload.path}`).expect(404);
      const created = await create({
        coverId: upload.id,
        authorIds: [brian.id],
      }).expect(201);
      const cover = publicCover(created.body);
      expect(cover).not.toContain(upload.id);
      expect(created.body).toEqual({
        ...emptyFields,
        title,
        id: uuid,
        authors: [brian],
        cover,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readBook((created.body as BookBody).id).expect(200, created.body);
      await request(api.server)
        .get(cover)
        .expect('Content-Type', 'image/png')
        .expect(200, PNG_IMAGE);
      await expect(access(upload.path)).rejects.toMatchObject({
        code: 'ENOENT',
      });
      await create({ coverId: upload.id }).expect(422, unavailable);
      await findCreated().expect(200, [created.body]);
    });

    it('публикует загрузку с неизвестным типом как двоичные данные', async () => {
      const upload = await uploadCover(actors.admin, 'page.html');
      const response = await create({ coverId: upload.id }).expect(201);
      const { cover } = response.body as BookBody;
      if (!cover) throw new Error('В ответе нет обложки');
      expect(cover).toMatch(/^\/uploads\/books\/[a-f0-9-]{36}\.bin$/);
      await request(api.server)
        .get(cover)
        .expect('Content-Type', 'application/octet-stream')
        .expect(200, PNG_IMAGE);
    });

    it.each(['чужой', 'просроченный'])(
      'отклоняет %s ID обложки без создания книги',
      async (kind) => {
        const upload = await uploadCover(
          kind === 'чужой' ? promoted : actors.admin,
        );
        const files = api.db.getRepository(MediaFile);
        try {
          if (kind === 'просроченный') {
            await files.update(upload.id, { expiresAt: new Date(0) });
          }
          await create({ coverId: upload.id }).expect(422, unavailable);
          await findCreated().expect(200, []);
          await access(upload.path);
        } finally {
          await files.delete(upload.id);
          await rm(upload.path, { force: true });
        }
      },
    );

    it('при одновременных запросах привязывает загрузку ровно один раз', async () => {
      const { id } = await uploadCover();
      const results = await Promise.all([
        create({ coverId: id }),
        create({ coverId: id }),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([201, 422]);
      expect(results.find((res) => res.status === 422)?.body).toEqual(
        unavailable,
      );
      const created = results.find((res) => res.status === 201)
        ?.body as BookBody;
      await findCreated().expect(200, [created]);
      await request(api.server)
        .get(publicCover(created))
        .expect(200, PNG_IMAGE);
    });

    it.each(['INSERT', 'COMMIT'])(
      'при отказе на %s из-за неверного автора позволяет повторить запрос с той же загрузкой',
      async (stage) => {
        const { id } = await uploadCover();
        const before = await publishedCovers();
        if (stage === 'COMMIT') {
          await api.db.query(`ALTER TABLE "book_authors" ALTER CONSTRAINT
            "book_authors_authorId_fkey" DEFERRABLE INITIALLY DEFERRED`);
        }
        try {
          await create({
            coverId: id,
            authorIds: [brian.id, MISSING_ID],
          }).expect(422, unavailableAuthors);
        } finally {
          if (stage === 'COMMIT') {
            await api.db.query(`ALTER TABLE "book_authors" ALTER CONSTRAINT
              "book_authors_authorId_fkey" NOT DEFERRABLE`);
          }
        }
        expect(await publishedCovers()).toEqual(before);
        await findCreated().expect(200, []);
        const retried = await create({
          coverId: id,
          authorIds: [brian.id],
        }).expect(201);
        expect(retried.body).toHaveProperty('authors', [brian]);
        await request(api.server)
          .get(publicCover(retried.body))
          .expect(200, PNG_IMAGE);
      },
    );

    it('при ошибке COMMIT удаляет новую копию и сохраняет загрузку для повтора', async () => {
      const upload = await uploadCover();
      const before = await publishedCovers();
      await rejectDuplicateTitleAtCommit(async () => {
        await create({
          title: dune.title,
          coverId: upload.id,
          authorIds: [brian.id],
        }).expect(500, internalError);
      });
      expect(await publishedCovers()).toEqual(before);
      await readBook(dune.id).expect(200, dune);
      const retried = await create({ coverId: upload.id }).expect(201);
      await request(api.server)
        .get(publicCover(retried.body))
        .expect(200, PNG_IMAGE);
    });

    const details = {
      genre: 'Фантастика',
      pageCount: 524,
      publishYear: 2006,
    };
    it.each([
      {
        result: 'создаёт книгу с двумя авторами для администратора',
        actor: () => actors.admin,
        fields: { ...details, authorIds: [brian.id, kevin.id] },
        expected: { ...details, authors: [brian, kevin] },
      },
      {
        result:
          'создаёт книгу по одному названию после повышения роли без повторного входа',
        actor: () => promoted,
        fields: {},
        expected: { authors: [] },
      },
    ])('$result', async ({ actor, fields, expected }) => {
      const response = await request(api.server)
        .post('/books')
        .auth(actor().token, { type: 'bearer' })
        .send({ title, ...fields })
        .expect(201);
      const created = response.body as BookBody;
      expect(created).toEqual({
        ...emptyFields,
        ...expected,
        title,
        id: uuid,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readBook(created.id).expect(200, created);
    });

    it.each([
      ...invalidFields.map(({ reason, fields, error }) => ({
        reason,
        body: { title, ...fields },
        error,
      })),
      {
        reason: 'запрос без названия',
        body: {},
        error: validation('title', 'title must be a string'),
      },
    ])('отклоняет $reason', async ({ body, error }) => {
      await request(api.server)
        .post('/books')
        .auth(actors.admin.token, { type: 'bearer' })
        .send(body)
        .expect(422, error);
    });
  });

  describe('PATCH /books/:id', () => {
    it('не меняет карточку через прежний PUT', async () => {
      await request(api.server)
        .put(`/books/${legacyEdit.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ title: 'Подмена' })
        .expect(404);
      await readBook(legacyEdit.id).expect(200, legacyEdit);
    });

    it('отказывает гостю до проверки формата и поиска книги', async () => {
      await request(api.server)
        .patch(`/books/${MISSING_ID}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .field('title', '')
        .expect(403, forbidden);
    });

    it('отказывает пользователю до валидации полей', async () => {
      await request(api.server)
        .patch(`/books/${MISSING_ID}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ title: null })
        .expect(403, forbidden);
    });

    it('отклоняет старую форму с файлом без изменения книги', async () => {
      await editBook(multipartEdit.id)
        .field('title', 'Подмена')
        .attach('cover', PNG_IMAGE, 'cover.png')
        .expect(415, {
          status: 415,
          message: 'Ожидается application/json',
          violations: {},
        });
      await readBook(multipartEdit.id).expect(200, multipartEdit);
    });

    it('отклоняет массив вместо объекта', async () => {
      await editBook(arrayEdit.id).send([]).expect(422);
      await readBook(arrayEdit.id).expect(200, arrayEdit);
    });

    it('проверяет существование книги до получения обложки и проверки авторов', async () => {
      await editBook(MISSING_ID)
        .send({ coverId: MISSING_ID, authorIds: [MISSING_ID] })
        .expect(404, notFound(MISSING_ID));
    });

    it('сохраняет обложку при пропуске, заменяет по ID и снимает по null', async () => {
      const { id } = illustrated;
      const first = await uploadCover();
      const second = await uploadCover();
      try {
        const saved = await editBook(id)
          .send({ coverId: first.id })
          .expect(200);
        const firstUrl = publicCover(saved.body);
        const kept = await editBook(id)
          .send({ pageCount: 180, publishYear: 2022 })
          .expect(200);
        expect(kept.body).toEqual({
          ...illustrated,
          pageCount: 180,
          publishYear: 2022,
          cover: firstUrl,
          updatedAt: timestamp,
        });
        await request(api.server).get(firstUrl).expect(200, PNG_IMAGE);
        await expect(access(first.path)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        const changed = await editBook(id)
          .send({ coverId: second.id })
          .expect(200);
        const secondUrl = publicCover(changed.body);
        expect(secondUrl).not.toBe(firstUrl);
        await request(api.server).get(firstUrl).expect(404);
        await request(api.server).get(secondUrl).expect(200, PNG_IMAGE);
        await expect(access(second.path)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        const cleared = await editBook(id).send({ coverId: null }).expect(200);
        expect(cleared.body).toHaveProperty('cover', null);
        await readBook(id).expect(200, cleared.body);
        await request(api.server).get(secondUrl).expect(404);
      } finally {
        await saveBooks([illustrated]);
      }
    });

    it('не расходует загрузку при неверном авторе и оставляет старую обложку', async () => {
      const { id } = missingAuthor;
      const initial = await uploadCover();
      const next = await uploadCover();
      try {
        const saved = await editBook(id)
          .send({ coverId: initial.id })
          .expect(200);
        const before = await publishedCovers();
        await editBook(id)
          .send({
            title: 'Подмена',
            authorIds: [kevin.id, MISSING_ID],
            coverId: next.id,
          })
          .expect(422, unavailableAuthors);
        expect(await publishedCovers()).toEqual(before);
        await readBook(id).expect(200, saved.body);
        await request(api.server)
          .get(publicCover(saved.body))
          .expect(200, PNG_IMAGE);
        const retried = await editBook(id)
          .send({ coverId: next.id, authorIds: [kevin.id] })
          .expect(200);
        expect(retried.body).toHaveProperty('authors', [kevin]);
        await request(api.server)
          .get(publicCover(retried.body))
          .expect(200, PNG_IMAGE);
        await readBook(joint.id).expect(200, joint);
      } finally {
        await editBook(id).send({ coverId: null });
        await saveBooks([missingAuthor]);
      }
    });

    it('не меняет авторов и обложку при повторной передаче использованного ID', async () => {
      const { id } = deniedCover;
      const upload = await uploadCover();
      try {
        const saved = await editBook(id)
          .send({ coverId: upload.id })
          .expect(200);
        await editBook(id)
          .send({ coverId: upload.id, authorIds: [] })
          .expect(422, unavailable);
        await readBook(id).expect(200, saved.body);
        await request(api.server)
          .get(publicCover(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editBook(id).send({ coverId: null });
        await saveBooks([deniedCover]);
      }
    });

    it('при пропаже оригинала не меняет книгу и позволяет повторить запрос', async () => {
      const { id } = coverFailure;
      const upload = await uploadCover();
      await rm(upload.path);
      try {
        await editBook(id)
          .send({ coverId: upload.id, title: 'Подмена' })
          .expect(500, internalError);
        await readBook(id).expect(200, coverFailure);
        await writeFile(upload.path, PNG_IMAGE, { flag: 'wx' });
        const retried = await editBook(id)
          .send({ coverId: upload.id })
          .expect(200);
        await request(api.server)
          .get(publicCover(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editBook(id).send({ coverId: null });
        await saveBooks([coverFailure]);
      }
    });

    it('при отказе на COMMIT восстанавливает авторов и обложку и позволяет повторить замену', async () => {
      const { id } = editRollback;
      const first = await uploadCover();
      const next = await uploadCover();
      try {
        const saved = await editBook(id)
          .send({ coverId: first.id })
          .expect(200);
        const before = await publishedCovers();
        await rejectDuplicateTitleAtCommit(async () => {
          await editBook(id)
            .send({
              title: dune.title,
              coverId: next.id,
              authorIds: [kevin.id],
            })
            .expect(500, internalError);
        });
        expect(await publishedCovers()).toEqual(before);
        await readBook(id).expect(200, saved.body);
        await request(api.server)
          .get(publicCover(saved.body))
          .expect(200, PNG_IMAGE);
        const retried = await editBook(id)
          .send({ coverId: next.id })
          .expect(200);
        await request(api.server)
          .get(publicCover(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editBook(id).send({ coverId: null });
        await saveBooks([editRollback]);
      }
    });

    it('при параллельной замене обложки сохраняет оба изменения и только последнюю копию', async () => {
      const { id } = concurrentEdit;
      const first = await uploadCover();
      const second = await uploadCover();
      try {
        const changes = await Promise.all([
          editBook(id).send({ pageCount: 12, coverId: first.id }).expect(200),
          editBook(id)
            .send({ genre: 'Поэзия', coverId: second.id })
            .expect(200),
        ]);
        const current = await readBook(id).expect(200);
        const cover = publicCover(current.body);
        expect(current.body).toEqual({
          ...concurrentEdit,
          pageCount: 12,
          genre: 'Поэзия',
          cover,
          updatedAt: timestamp,
        });
        const urls = changes.map(({ body }) => publicCover(body));
        expect(urls).toContain(cover);
        expect(new Set(urls).size).toBe(2);
        for (const url of urls) {
          await request(api.server)
            .get(url)
            .expect(url === cover ? 200 : 404);
        }
      } finally {
        await editBook(id).send({ coverId: null });
        await saveBooks([concurrentEdit]);
      }
    });

    it.each(rejectedWrites)(
      'отказывает в изменении $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(request(api.server).patch(`/books/${forUpdate.id}`))
          .send({ title: 'Изменено' })
          .expect(error.status, error);
        await readBook(forUpdate.id).expect(200, forUpdate);
      },
    );

    it.each(updates)('$result', async ({ original, fields, expected }) => {
      try {
        const response = await editBook(original.id).send(fields).expect(200);
        expect(response.body).toEqual({
          ...original,
          ...expected,
          updatedAt: timestamp,
        });
        expect(response.body).not.toHaveProperty(
          'updatedAt',
          original.updatedAt,
        );
        await readBook(original.id).expect(200, response.body);
      } finally {
        await saveBooks([original]);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения книги',
      async ({ fields, error, original }) => {
        await request(api.server)
          .patch(`/books/${original.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ title: 'Изменено', ...fields })
          .expect(422, error);
        await readBook(original.id).expect(200, original);
      },
    );

    it.each([MISSING_ID, 'not-a-uuid'])(
      'сообщает об отсутствии книги с ID %s',
      async (id) => {
        await request(api.server)
          .patch(`/books/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ title: 'Изменено' })
          .expect(404, notFound(id));
      },
    );
  });

  describe('DELETE /books/:id', () => {
    function remove(id: string) {
      return request(api.server)
        .delete(`/books/${id}`)
        .auth(actors.admin.token, { type: 'bearer' });
    }

    const inUse = {
      status: 409,
      message: 'Книга используется в пользовательских списках',
      violations: {},
    };

    it('после снятия последней привязки удаляет книгу с обложкой и сохраняет автора', async () => {
      const { id } = lastReader;
      const upload = await uploadCover();
      try {
        const saved = await editBook(id)
          .send({ coverId: upload.id })
          .expect(200);
        const url = publicCover(saved.body);
        await remove(id).expect(409, inUse);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await request(api.server)
          .delete(`/user-books/${lastEntryId}`)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, { id: lastEntryId });
        await readBook(id).expect(200, saved.body);
        await remove(id).expect(204, '');
        await readBook(id).expect(404, notFound(id));
        await request(api.server).get(url).expect(404);
        await request(api.server)
          .get(`/authors/${brian.id}`)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, brian);
      } finally {
        await saveBooks([lastReader]);
        await api.db.getRepository(UserBook).save({
          id: lastEntryId,
          userId: actors.user.id,
          bookId: id,
        });
      }
    });

    it('сохраняет общую обложку, пока на неё ссылается другая книга', async () => {
      try {
        await remove(sharedCover.id).expect(204, '');
        await readBook(keepCover.id).expect(200, keepCover);
        await request(api.server).get(legacyUrl).expect(200, PNG_IMAGE);
      } finally {
        await saveBooks([sharedCover]);
      }
    });

    it.each(otherReferences)(
      'при другом внешнем ключе и отказе на $stage возвращает 500 и сохраняет обложку',
      async ({ mode, original }) => {
        const { id } = original;
        const upload = await uploadCover();
        await api.db.query(`CREATE TABLE test_book_reference (
        book_id uuid REFERENCES "book" ("id") ${mode}
      )`);
        try {
          await api.db.query('INSERT INTO test_book_reference VALUES ($1)', [
            id,
          ]);
          const saved = await editBook(id)
            .send({ coverId: upload.id })
            .expect(200);
          await remove(id).expect(500, internalError);
          await readBook(id).expect(200, saved.body);
          await request(api.server)
            .get(publicCover(saved.body))
            .expect(200, PNG_IMAGE);
        } finally {
          await api.db.query('DROP TABLE test_book_reference');
          await editBook(id).send({ coverId: null });
          await saveBooks([original]);
        }
      },
    );

    it.each(rejectedWrites)(
      'отказывает в удалении $reason',
      async ({ authorize, error, forDelete }) => {
        await authorize(
          request(api.server).delete(`/books/${forDelete.id}`),
        ).expect(error.status, error);
        await readBook(forDelete.id).expect(200, forDelete);
      },
    );

    it('удаляет книгу из каталога по запросу администратора', async () => {
      try {
        const response = await remove(removable.id).expect(204, '');
        expect(response.headers).not.toHaveProperty('content-type');
        await request(api.server)
          .get(`/authors/${brian.id}`)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, brian);
        await readBook(removable.id).expect(404, notFound(removable.id));
      } finally {
        await saveBooks([removable]);
      }
    });

    it('блокирует удаление книги неактивного владельца', async () => {
      await remove(inactiveBook.id).expect(409, inUse);
      await readBook(inactiveBook.id).expect(200, inactiveBook);
      const response = await request(api.server)
        .get(`/user/${inactive.id}/books`)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(200);
      expect(response.body).toMatchObject([
        {
          id: inactiveEntryId,
          bookId: inactiveBook.id,
          rating: 0,
          comment: 'Сохранить у неактивного пользователя',
        },
      ]);
    });

    it('при одном читателе возвращает 409 и сохраняет книгу, обложку и личный комментарий', async () => {
      await remove(singleReader.id).expect(409, inUse);
      await readBook(singleReader.id).expect(200, singleReader);
      await request(api.server).get(coverUrl).expect(200, PNG_IMAGE);
      const response = await request(api.server)
        .get(`/user-books/${singleEntryId}`)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200);
      expect(response.body).toEqual({
        id: singleEntryId,
        bookId: singleReader.id,
        rating: 0,
        readAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        userId: actors.user.id,
        book: singleReader,
        comment: 'Личная заметка',
      });
    });

    it('при двух читателях возвращает 409 и сохраняет обе оценки и связь с автором', async () => {
      await remove(shared.id).expect(409, inUse);
      await readBook(shared.id).expect(200, shared);
      await request(api.server).get(readersUrl).expect(200, PNG_IMAGE);
      const entries = [
        { id: adminEntryId, owner: actors.admin, rating: 80 },
        { id: userEntryId, owner: actors.user, rating: 60 },
      ];
      for (const { id, owner, rating } of entries) {
        const response = await request(api.server)
          .get(`/user-books/${id}`)
          .auth(owner.token, { type: 'bearer' })
          .expect(200);
        expect(response.body).toEqual({
          id,
          book: shared,
          readAt: null,
          comment: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          userId: owner.id,
          bookId: shared.id,
          rating,
        });
      }
    });

    it.each([MISSING_ID, 'not-a-uuid'])(
      'сообщает об отсутствии книги с ID %s',
      async (id) => {
        await remove(id).expect(404, notFound(id));
      },
    );
  });
});
