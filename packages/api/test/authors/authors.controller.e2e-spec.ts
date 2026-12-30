import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Author } from '../../src/authors/entities/author.entity';
import { Book } from '../../src/books/entities/book.entity';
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
  comment: string | null;
  photo: string | null;
  createdAt: string;
  updatedAt: string;
}

const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);
const uuid: unknown = expect.stringMatching(
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
);

function author(
  fullName: string,
  fields: Partial<AuthorBody> = {},
): AuthorBody {
  return {
    id: randomUUID(),
    fullName,
    comment: null,
    photo: null,
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    ...fields,
  };
}

function notFound(id: string) {
  return {
    status: 404,
    message: `Автор с ID ${id} не найден`,
    violations: {},
  };
}

function validation(field: string, message: string) {
  return { status: 422, message, violations: { [field]: message } };
}

describe('AuthorsController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveAdmin: Actor;

  const readers = ['guest', 'user', 'admin'] as const;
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
    {
      reason: 'с токеном отключённого администратора',
      authorize: (test: request.Test) =>
        test.auth(inactiveAdmin.token, { type: 'bearer' }),
      error: {
        status: 401,
        message: 'User not found or inactive',
        violations: {},
      },
    },
  ];
  const rejectedWrites = [
    ...rejectedSessions,
    ...(['user', 'guest'] as const).map((role) => ({
      reason: `с ролью ${role}`,
      authorize: (test: request.Test) =>
        test.auth(actors[role].token, { type: 'bearer' }),
      error: { status: 403, message: 'Admin access required', violations: {} },
    })),
  ].map((row, index) => ({
    ...row,
    forUpdate: author(`Protected edit ${index}`),
    forDelete: author(`Protected delete ${index}`),
  }));
  const missingIds = [MISSING_ID, 'not-a-uuid'];

  const arkady = author('Arkady Strugatsky');
  const boris = author('Boris Strugatsky', {
    createdAt: '1990-01-01T00:00:00.000Z',
  });
  const neil = author('Neil Gaiman', {
    comment: 'Strugatsky упоминается только в комментарии',
  });
  const terry = author('Terry Pratchett');
  const bookId = randomUUID();
  const writers = Array.from({ length: 11 }, (_, i) =>
    author(`Writer ${String(i + 1).padStart(2, '0')}`),
  );
  const removable = author('Zora Neale Hurston');
  const editable = author('Octavia Butler', {
    comment: 'Прежний комментарий',
    createdAt: '2022-01-01T00:00:00.000Z',
    updatedAt: '2022-01-01T00:00:00.000Z',
  });
  const clearComment = author('Jane Austen', { comment: 'Убрать' });
  const keepComment = author('Le Guin', { comment: 'Сохранить' });

  const invalidFields = [
    {
      reason: 'число вместо имени',
      fields: { fullName: 25 },
      error: validation('fullName', 'fullName must be a string'),
    },
    {
      reason: 'нестроковый комментарий',
      fields: { comment: false },
      error: validation('comment', 'comment must be a string'),
    },
    {
      reason: 'неизвестное поле',
      fields: { extra: 'лишнее' },
      error: validation('property', 'property extra should not exist'),
    },
    {
      reason: 'переданный в теле идентификатор',
      fields: { id: MISSING_ID },
      error: validation('property', 'property id should not exist'),
    },
    {
      reason: 'запись связи с книгой через books',
      fields: { books: [{ id: bookId }] },
      error: validation('property', 'property books should not exist'),
    },
    {
      reason: 'путь к фотографии в JSON',
      fields: { photo: '/uploads/authors/other.png' },
      error: validation('property', 'property photo should not exist'),
    },
  ];
  const invalidUpdates = [
    ...invalidFields,
    {
      reason: 'строку вместо флага удаления фото',
      fields: { removePhoto: 'true' },
      error: validation('removePhoto', 'removePhoto must be a boolean value'),
    },
    ...['', '   ', null].map((fullName) => ({
      reason: `имя ${JSON.stringify(fullName)}`,
      fields: { fullName },
      error: {
        status: 422,
        message: 'Произошла ошибка при обновлении автора',
        violations: { fullName: 'Имя автора не может быть пустым' },
      },
    })),
  ].map((row, index) => ({
    ...row,
    original: author(`Validation ${index}`, { comment: 'Исходный' }),
  }));
  const catalog = [
    neil,
    terry,
    boris,
    arkady,
    removable,
    editable,
    clearComment,
    keepComment,
    ...writers.toReversed(),
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
  ];

  async function saveAuthors(...items: AuthorBody[]) {
    await api.db.getRepository(Author).upsert(
      items.map((item) => ({
        ...item,
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      })),
      ['id'],
    );
  }

  async function saveBook() {
    await api.db.getRepository(Book).save({
      id: bookId,
      title: 'Good Omens',
      authors: [{ id: neil.id }, { id: terry.id }],
    });
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    inactiveAdmin = await createActor(api, {
      username: 'former_admin',
      role: UserRole.ADMIN,
    });
    await api.db
      .getRepository(User)
      .update(inactiveAdmin.id, { isActive: false });
    await saveAuthors(...catalog);
    await saveBook();
  });

  afterAll(async () => {
    await api?.close();
  });

  function checkReadAccess(path: string) {
    it.each(rejectedSessions)(
      'отклоняет запрос $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).get(path)).expect(
          error.status,
          error,
        );
      },
    );
  }

  function readAuthor(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/authors/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  describe('GET /authors', () => {
    checkReadAccess('/authors');

    it.each(readers)('возвращает весь справочник для роли %s', async (role) => {
      const response = await request(api.server)
        .get('/authors')
        .auth(actors[role].token, { type: 'bearer' })
        .expect(200);
      expectCatalog(response.body);
    });

    it.each([
      {
        order: 'по имени по умолчанию',
        query: { limit: 1 },
        expected: [arkady],
      },
      {
        order: 'по имени по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        expected: [arkady, boris],
      },
      {
        order: 'по имени по убыванию',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        expected: [removable, writers[10]],
      },
      {
        order: 'от самого раннего',
        query: { sortBy: 'createdAt', sortOrder: 'ASC', limit: 1 },
        expected: [boris],
      },
      {
        order: 'от самого нового',
        query: { sortBy: 'createdAt', sortOrder: 'DESC', limit: 1 },
        expected: [editable],
      },
    ])(
      'ограничивает выдачу после сортировки $order',
      async ({ query, expected }) => {
        await request(api.server)
          .get('/authors')
          .auth(actors.guest.token, { type: 'bearer' })
          .query(query)
          .expect(200, expected);
      },
    );

    it.each([
      { limit: '0' },
      { limit: '-1' },
      { limit: 'abc' },
      { sortBy: 'unknown' },
    ])(
      'возвращает весь справочник при неподдерживаемом параметре %j',
      async (query) => {
        const response = await request(api.server)
          .get('/authors')
          .auth(actors.user.token, { type: 'bearer' })
          .query(query)
          .expect(200);
        expectCatalog(response.body);
      },
    );
  });

  describe('GET /authors/stats', () => {
    checkReadAccess('/authors/stats');

    it.each(readers)(
      'возвращает точное число авторов для роли %s',
      async (role) => {
        await request(api.server)
          .get('/authors/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: catalog.length });
      },
    );
  });

  describe('GET /authors/search', () => {
    checkReadAccess('/authors/search?q=Strugatsky');

    it.each(readers)(
      'для роли %s ищет подстроку без учёта регистра только в имени',
      async (role) => {
        await request(api.server)
          .get('/authors/search')
          .auth(actors[role].token, { type: 'bearer' })
          .query({ q: 'rUgAt' })
          .expect(200, [arkady, boris]);
      },
    );

    it('возвращает первые десять совпадений по алфавиту', async () => {
      await request(api.server)
        .get('/authors/search')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ q: 'Writer' })
        .expect(200, writers.slice(0, 10));
    });

    it('возвращает пустой массив при отсутствии совпадений', async () => {
      await request(api.server)
        .get('/authors/search')
        .auth(actors.guest.token, { type: 'bearer' })
        .query({ q: 'Нет такого автора' })
        .expect(200, []);
    });
  });

  describe('GET /authors/:id', () => {
    checkReadAccess(`/authors/${neil.id}`);

    it.each(readers)(
      'для роли %s возвращает карточку без обратной ссылки на книги',
      async (role) => {
        await readAuthor(neil.id, role).expect(200, neil);
      },
    );

    it.each(readers.flatMap((role) => missingIds.map((id) => ({ role, id }))))(
      'для роли $role сообщает об отсутствии автора с ID $id',
      async ({ role, id }) => {
        await readAuthor(id, role).expect(404, notFound(id));
      },
    );
  });

  describe('POST /authors', () => {
    const fullName = 'Фёдор Достоевский';
    const comment = 'Классик';

    afterEach(async () => {
      await api.db.getRepository(Author).delete({ fullName });
    });

    it.each(rejectedWrites)(
      'не создаёт автора $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/authors'))
          .send({ fullName })
          .expect(error.status, error);
        await request(api.server)
          .get('/authors/search')
          .auth(actors.admin.token, { type: 'bearer' })
          .query({ q: fullName })
          .expect(200, []);
      },
    );

    it('проверяет права гостя до валидации пустого тела', async () => {
      await request(api.server)
        .post('/authors')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('сохраняет созданного администратором автора с комментарием', async () => {
      const response = await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, comment })
        .expect(201);
      const created = response.body as AuthorBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        comment,
        photo: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readAuthor(created.id).expect(200, created);
    });

    it('публикует загруженное администратором фото по адресу из карточки', async () => {
      const response = await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .field('fullName', fullName)
        .attach('photo', PNG_IMAGE, 'author-portrait.png')
        .expect(201);
      const created = response.body as AuthorBody & { photo: string };
      expect(created.photo).toMatch(/^\/uploads\/authors\/[^/]+\.png$/);
      expect(created).toEqual({
        id: uuid,
        fullName,
        comment: null,
        photo: created.photo,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readAuthor(created.id).expect(200, created);
      await request(api.server)
        .get(created.photo)
        .expect('Content-Type', 'image/png')
        .expect(200, PNG_IMAGE);
    });

    it.each(invalidFields)('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, ...fields })
        .expect(422, error);
    });

    it('возвращает нарушения обоих полей с первой ошибкой в message', async () => {
      await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: false, comment: 123 })
        .expect(422, {
          status: 422,
          message: 'fullName must be a string',
          violations: {
            fullName: 'fullName must be a string',
            comment: 'comment must be a string',
          },
        });
    });

    it.each([{}, { fullName: null }])(
      'требует строковое имя для тела %j',
      async (body) => {
        await request(api.server)
          .post('/authors')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(body)
          .expect(422, validation('fullName', 'fullName must be a string'));
      },
    );

    it.each(['', '   '])('отклоняет пустое имя %j', async (value) => {
      await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: value })
        .expect(422, {
          status: 422,
          message: 'Произошла ошибка при создании автора',
          violations: { fullName: 'Имя автора обязательно' },
        });
    });
  });

  describe('PUT /authors/:id', () => {
    it.each(rejectedWrites)(
      'не изменяет автора $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(request(api.server).put(`/authors/${forUpdate.id}`))
          .send({ fullName: 'Подмена' })
          .expect(error.status, error);
        await readAuthor(forUpdate.id).expect(200, forUpdate);
      },
    );

    it.each([
      {
        result: 'меняет имя и комментарий',
        original: editable,
        fields: { fullName: 'Octavia E. Butler', comment: 'Новый комментарий' },
      },
      {
        result: 'сохраняет пропущенный комментарий',
        original: keepComment,
        fields: { fullName: 'Ursula Le Guin' },
      },
      {
        result: 'очищает комментарий по null и сохраняет имя',
        original: clearComment,
        fields: { comment: null },
      },
    ])('по запросу администратора $result', async ({ original, fields }) => {
      try {
        const response = await request(api.server)
          .put(`/authors/${original.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send(fields)
          .expect(200);
        // В ответе PUT пропущенное имя отсутствует, а пропущенный комментарий равен null.
        expect(response.body).toEqual({
          id: original.id,
          photo: original.photo,
          comment: null,
          ...fields,
          createdAt: original.createdAt,
          updatedAt: timestamp,
        });
        const { updatedAt } = response.body as Pick<AuthorBody, 'updatedAt'>;
        expect(updatedAt).not.toBe(original.updatedAt);
        await readAuthor(original.id).expect(200, {
          ...original,
          ...fields,
          updatedAt,
        });
      } finally {
        await saveAuthors(original);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await request(api.server)
          .put(`/authors/${original.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await readAuthor(original.id).expect(200, original);
      },
    );

    it.each(missingIds)('сообщает об отсутствии автора с ID %s', async (id) => {
      await request(api.server)
        .put(`/authors/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: 'Новое имя' })
        .expect(404, notFound(id));
    });
  });

  describe('DELETE /authors/:id', () => {
    it.each(rejectedWrites)(
      'не удаляет автора $reason',
      async ({ authorize, error, forDelete }) => {
        await authorize(
          request(api.server).delete(`/authors/${forDelete.id}`),
        ).expect(error.status, error);
        await readAuthor(forDelete.id).expect(200, forDelete);
      },
    );

    it('удаляет автора по запросу администратора и возвращает пустое тело', async () => {
      try {
        await request(api.server)
          .delete(`/authors/${removable.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, '');
        await readAuthor(removable.id).expect(404, notFound(removable.id));
      } finally {
        await saveAuthors(removable);
      }
    });

    it('при удалении соавтора сохраняет книгу и оставшегося автора', async () => {
      const readBook = () =>
        request(api.server)
          .get(`/books/${bookId}`)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200);
      const before = await readBook();
      expect(before.body).toHaveProperty(
        'authors',
        expect.arrayContaining([neil, terry]),
      );
      try {
        await request(api.server)
          .delete(`/authors/${terry.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, '');
        await readAuthor(terry.id).expect(404, notFound(terry.id));
        const after = await readBook();
        expect(after.body).toMatchObject({
          id: bookId,
          title: 'Good Omens',
          authors: [neil],
        });
      } finally {
        await saveAuthors(terry);
        await saveBook();
      }
    });

    it.each(missingIds)('сообщает об отсутствии автора с ID %s', async (id) => {
      await request(api.server)
        .delete(`/authors/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(404, notFound(id));
    });
  });
});
