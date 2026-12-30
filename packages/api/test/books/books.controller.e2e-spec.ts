import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Author } from '../../src/authors/entities/author.entity';
import { Book } from '../../src/books/entities/book.entity';
import { UserBook } from '../../src/user-lists/entities/user-book.entity';
import { User, UserRole } from '../../src/users/entities/user.entity';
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
  comment: string | null;
  cover: string | null;
  authors: AuthorBody[];
  createdAt: string;
  updatedAt: string;
}

const past = '2000-01-01T12:00:00.000Z';
const emptyFields = {
  genre: null,
  publishYear: null,
  pageCount: null,
  comment: null,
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
    comment: 'Первая книга цикла',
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
  const illustrated = book('Иллюстрированное издание');
  const removable = book('Книга без читателей');
  const shared = book('Книга двух читателей', { authors: [brian] });
  const adminEntryId = randomUUID();
  const userEntryId = randomUUID();

  const readers = [
    { name: 'гостя', actor: () => actors.guest },
    { name: 'пользователя', actor: () => actors.user },
    { name: 'администратора', actor: () => actors.admin },
  ];
  const rejectedSessions = [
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

  const invalidFields = [
    // Фильтр ошибок DTO берёт ключ нарушения из первого слова сообщения.
    {
      reason: 'нестроковое название',
      fields: { title: 23 },
      error: validation('title', 'title must be a string'),
    },
    {
      reason: 'неизвестное поле',
      fields: { extra: 'лишнее' },
      error: validation('property', 'property extra should not exist'),
    },
    {
      reason: 'повторяющийся идентификатор автора',
      fields: { authorIds: [frank.id, frank.id] },
      error: validation('All', "All authorIds's elements must be unique"),
    },
    {
      reason: 'некорректный UUID автора',
      fields: { authorIds: ['not-a-uuid'] },
      error: validation('each', 'each value in authorIds must be a UUID'),
    },
    {
      reason: 'отсутствующего автора среди существующих',
      fields: { authorIds: [frank.id, MISSING_ID] },
      error: {
        status: 422,
        message: 'Произошла ошибка при сохранении книги',
        violations: { authorIds: `Авторы не найдены: ${MISSING_ID}` },
      },
    },
  ];
  const invalidUpdates = [
    ...invalidFields,
    {
      reason: 'название из пробелов',
      fields: { title: '   ' },
      error: {
        status: 422,
        message: 'Произошла ошибка при обновлении книги',
        violations: { title: 'Название не может быть пустым' },
      },
    },
  ].map((row) => ({
    ...row,
    original: book(`До изменения: ${row.reason}`, { authors: [brian] }),
  }));

  const updates = [
    {
      result: 'меняет только название при частичном обновлении',
      original: book('Прежнее название', {
        authors: [brian],
        genre: 'Роман',
        comment: 'Сохранить',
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
    {
      result: 'оставляет прежний комментарий при передаче нового',
      original: book('С комментарием', { comment: 'Исходный' }),
      fields: { comment: 'Исправленный' },
      expected: { comment: 'Исходный' },
    },
  ];

  const fixtures = [
    ...matches,
    otherNovel,
    illustrated,
    removable,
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
    demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });

    const users = api.db.getRepository(User);
    await users.update(inactive.id, { isActive: false });
    await users.delete(deleted.id);
    await users.update(promoted.id, { role: UserRole.ADMIN });
    await users.update(demoted.id, { role: UserRole.USER });

    await api.db.getRepository(Author).save(
      [frank, brian, kevin].map((author) => ({
        ...author,
        ...dates(author),
      })),
    );
    await saveBooks(fixtures);
    await api.db.getRepository(UserBook).insert([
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
    await api?.close();
  });

  function readBook(id: string) {
    return request(api.server)
      .get(`/books/${id}`)
      .auth(actors.guest.token, { type: 'bearer' });
  }

  function checkReadAccess(path: string) {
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

  describe('GET /books', () => {
    checkReadAccess('/books');

    it.each(readers)('возвращает весь каталог для $name', async ({ actor }) => {
      const response = await request(api.server)
        .get('/books')
        .auth(actor().token, { type: 'bearer' })
        .expect(200);
      const books = response.body as BookBody[];
      expect(books.map(({ id }) => id).sort()).toEqual(
        fixtures.map(({ id }) => id).sort(),
      );
      expect(books).toContainEqual(dune);
    });

    it.each([
      { state: 'неактивной', actor: () => inactive },
      { state: 'удалённой', actor: () => deleted },
    ])('отказывает по токену $state учётной записи', async ({ actor }) => {
      await request(api.server)
        .get('/books')
        .auth(actor().token, { type: 'bearer' })
        .expect(401, {
          status: 401,
          message: 'User not found or inactive',
          violations: {},
        });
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
        filter: 'при неподдерживаемой сортировке',
        query: { search: 'Dune', sortBy: 'rating', sortOrder: 'DESC' },
        expected: matches,
      },
      {
        filter: 'при нулевом лимите',
        query: { search: 'Dune', limit: 0 },
        expected: matches,
      },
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

    it('возвращает одну книгу при limit=1', async () => {
      const response = await request(api.server)
        .get('/books')
        .query({ limit: 1 })
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200);
      const books = response.body as BookBody[];
      expect(books).toHaveLength(1);
      expect(fixtures.map(({ id }) => id)).toContain(books[0].id);
    });

    it.each([
      { field: 'authorId', query: { authorId: 'not-a-uuid' } },
      { field: 'sortOrder', query: { sortBy: 'title', sortOrder: 'invalid' } },
    ])(
      'возвращает общую ошибку 500 при некорректном $field',
      async ({ query }) => {
        await request(api.server)
          .get('/books')
          .query(query)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
      },
    );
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
          .expect(200, { total: fixtures.length, thisMonth: 1 });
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

    afterEach(async () => {
      await api.db.getRepository(Book).delete({ title });
    });

    it.each([
      ...rejectedWrites,
      {
        reason: 'после отзыва прав администратора',
        authorize: (test: request.Test) =>
          test.auth(demoted.token, { type: 'bearer' }),
        error: forbidden,
      },
    ])('отказывает в создании $reason', async ({ authorize, error }) => {
      await authorize(request(api.server).post('/books'))
        .send({ title })
        .expect(error.status, error);
      await request(api.server)
        .get('/books')
        .query({ search: title })
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200, []);
    });

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/books')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, forbidden);
    });

    const details = {
      genre: 'Фантастика',
      pageCount: 524,
      publishYear: 2006,
      comment: 'Продолжение цикла',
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
      const { id, createdAt, updatedAt } = created;
      expect(id).toMatch(/^[a-f0-9-]{36}$/);
      expect(new Date(createdAt).toISOString()).toBe(createdAt);
      expect(new Date(updatedAt).toISOString()).toBe(updatedAt);
      const stored = await readBook(id).expect(200);
      for (const result of [created, stored.body as BookBody]) {
        expect({ ...result, authors: result.authors.toSorted(byId) }).toEqual({
          ...emptyFields,
          ...expected,
          title,
          id,
          createdAt,
          updatedAt,
          authors: expected.authors.toSorted(byId),
        });
      }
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
      {
        reason: 'название из пробелов',
        body: { title: '   ' },
        error: {
          status: 422,
          message: 'Произошла ошибка при создании книги',
          violations: { title: 'Название обязательно' },
        },
      },
    ])('отклоняет $reason', async ({ body, error }) => {
      await request(api.server)
        .post('/books')
        .auth(actors.admin.token, { type: 'bearer' })
        .send(body)
        .expect(422, error);
    });
  });

  describe('PUT /books/:id', () => {
    it.each(rejectedWrites)(
      'отказывает в изменении $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(request(api.server).put(`/books/${forUpdate.id}`))
          .send({ title: 'Изменено' })
          .expect(error.status, error);
        await readBook(forUpdate.id).expect(200, forUpdate);
      },
    );

    it.each(updates)('$result', async ({ original, fields, expected }) => {
      const response = await request(api.server)
        .put(`/books/${original.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send(fields)
        .expect(200);
      const { updatedAt } = response.body as BookBody;
      expect(new Date(updatedAt).toISOString()).toBe(updatedAt);
      const updated = { ...original, ...expected, updatedAt };
      expect(response.body).toEqual(updated);
      await readBook(original.id).expect(200, updated);
    });

    it('возвращает публичный адрес загруженной обложки книги', async () => {
      const filename = `books-${illustrated.id}.png`;
      try {
        const response = await request(api.server)
          .put(`/books/${illustrated.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .field('pageCount', '180')
          .field('publishYear', '2022')
          .attach('cover', PNG_IMAGE, filename)
          .expect(200);
        const { cover, updatedAt } = response.body as BookBody & {
          cover: string;
        };
        expect(cover).toMatch(/^\/uploads\/books\/[^/]+\.png$/);
        const updated = {
          ...illustrated,
          pageCount: 180,
          publishYear: 2022,
          cover,
          updatedAt,
        };
        expect(response.body).toEqual(updated);
        await readBook(illustrated.id).expect(200, updated);
        await request(api.server)
          .get(cover)
          .expect(200, PNG_IMAGE)
          .expect('Content-Type', 'image/png');
      } finally {
        await request(api.server)
          .put(`/books/${illustrated.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ removeCover: true })
          .expect(200);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения книги',
      async ({ fields, error, original }) => {
        await request(api.server)
          .put(`/books/${original.id}`)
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
          .put(`/books/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ title: 'Изменено' })
          .expect(404, notFound(id));
      },
    );
  });

  describe('DELETE /books/:id', () => {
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
        await request(api.server)
          .delete(`/books/${removable.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, '');
        await readBook(removable.id).expect(404, notFound(removable.id));
      } finally {
        await saveBooks([removable]);
      }
    });

    it('удаляет записи о книге из списков обоих читателей', async () => {
      const entries = [
        { id: adminEntryId, owner: actors.admin },
        { id: userEntryId, owner: actors.user },
      ];
      for (const { id, owner } of entries) {
        const response = await request(api.server)
          .get(`/user-books/${id}`)
          .auth(owner.token, { type: 'bearer' })
          .expect(200);
        expect(response.body).toMatchObject({
          id,
          userId: owner.id,
          bookId: shared.id,
        });
      }

      try {
        await request(api.server)
          .delete(`/books/${shared.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, '');
        await readBook(shared.id).expect(404, notFound(shared.id));
        for (const { id, owner } of entries) {
          await request(api.server)
            .get(`/user-books/${id}`)
            .auth(owner.token, { type: 'bearer' })
            .expect(404, {
              status: 404,
              message: 'UserBook not found',
              violations: {},
            });
        }
      } finally {
        await saveBooks([shared]);
      }
    });

    it.each([MISSING_ID, 'not-a-uuid'])(
      'сообщает об отсутствии книги с ID %s',
      async (id) => {
        await request(api.server)
          .delete(`/books/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(404, notFound(id));
      },
    );
  });
});
