import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import { Author } from '../../src/authors/entities/author.entity';
import { Book } from '../../src/books/entities/book.entity';
import { MediaFile } from '../../src/files/entities/media-file.entity';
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
  const photoEdit = author('Mary Shelley');
  const failedPhotoEdit = author('Margaret Atwood');
  const missingOriginalEdit = author('Kazuo Ishiguro');
  const rolledBackEdit = author('James Baldwin');
  const legacyPhotoEdit = author('Doris Lessing', {
    photo: '/uploads/legacy/lessing.png',
  });
  const photoDelete = author('Kurt Vonnegut');
  const rolledBackDelete = author('Tove Jansson');
  const legacyPhotoDelete = author('Joseph Conrad', {
    photo: '/uploads/legacy/conrad.png',
  });
  const multipartEdit = author('Harper Lee');
  const legacyEdit = author('Louisa May Alcott');
  const deniedEdit = author('Virginia Woolf');
  const arrayEdit = author('Toni Morrison');
  const concurrentEdit = author('F. Herbert');
  const emptyEdit = author('Daphne du Maurier', {
    updatedAt: '2100-01-01T00:00:00.000Z',
  });
  const repeatedEdit = author('Iris Murdoch', { comment: 'Без изменений' });
  const alreadyCleared = author('Sylvia Plath');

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
      error: validation('extra', 'property extra should not exist'),
    },
    {
      reason: 'переданный в теле идентификатор',
      fields: { id: MISSING_ID },
      error: validation('id', 'property id should not exist'),
    },
    {
      reason: 'запись связи с книгой через books',
      fields: { books: [{ id: bookId }] },
      error: validation('books', 'property books should not exist'),
    },
    {
      reason: 'путь к фотографии в JSON',
      fields: { photo: '/uploads/authors/other.png' },
      error: validation('photo', 'property photo should not exist'),
    },
    {
      reason: 'URL вместо ID фотографии',
      fields: { photoId: 'https://example.com/image.jpg' },
      error: validation('photoId', 'photoId must be a UUID'),
    },
    {
      reason: 'старый флаг удаления фото',
      fields: { removePhoto: true },
      error: validation('removePhoto', 'property removePhoto should not exist'),
    },
  ];
  const invalidUpdates = [
    ...invalidFields,
    {
      reason: 'null вместо имени',
      fields: { fullName: null },
      error: validation('fullName', 'fullName must be a string'),
    },
    ...['', '   '].map((fullName) => ({
      reason: `имя ${JSON.stringify(fullName)}`,
      fields: { fullName },
      error: validation('fullName', 'Имя автора не может быть пустым'),
    })),
  ].map((row, index) => ({
    ...row,
    original: author(`Validation ${index}`, { comment: 'Исходный' }),
  }));
  const sharedPhotos = ['замена', 'снятие', 'удаление карточки'].map(
    (operation, index) => {
      const photo = `/uploads/authors/${randomUUID()}.png`;
      return {
        operation,
        photo,
        first: author(`Legacy ${index} A`, { photo }),
        second: author(`Legacy ${index} B`, { photo }),
      };
    },
  );
  const catalog = [
    ...sharedPhotos.flatMap(({ first, second }) => [first, second]),
    neil,
    terry,
    boris,
    arkady,
    removable,
    editable,
    clearComment,
    keepComment,
    photoEdit,
    failedPhotoEdit,
    missingOriginalEdit,
    rolledBackEdit,
    legacyPhotoEdit,
    photoDelete,
    rolledBackDelete,
    legacyPhotoDelete,
    multipartEdit,
    legacyEdit,
    deniedEdit,
    arrayEdit,
    concurrentEdit,
    emptyEdit,
    repeatedEdit,
    alreadyCleared,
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

  async function uploadPhoto(
    actor = actors.admin,
    bytes: Buffer = PNG_IMAGE,
    filename = 'portrait.png',
  ): Promise<string> {
    const response = await request(api.server)
      .post('/files')
      .auth(actor.token, { type: 'bearer' })
      .attach('file', bytes, filename)
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function photoPath(id: string): Promise<string> {
    const file = await api.db.getRepository(MediaFile).findOneByOrFail({ id });
    return file.path;
  }

  function publicPhoto(body: unknown): string {
    const { photo } = body as AuthorBody;
    if (!photo) throw new Error('В ответе нет фотографии');
    expect(photo).toMatch(/^\/uploads\/authors\/[a-f0-9-]{36}\.png$/);
    return photo;
  }

  function editAuthor(id: string) {
    return request(api.server)
      .patch(`/authors/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function rejectDuplicateNameAtCommit(write: () => Promise<void>) {
    // PostgreSQL проверяет уникальность имени только на COMMIT.
    await api.db
      .query(`ALTER TABLE "author" ADD CONSTRAINT test_reject_author_write
        UNIQUE ("fullName") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await write();
    } finally {
      await api.db.query(
        'ALTER TABLE "author" DROP CONSTRAINT test_reject_author_write',
      );
    }
  }

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  describe('OpenAPI авторов', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const authorRef = { $ref: '#/components/schemas/AuthorDto' };
    const statsRef = { $ref: '#/components/schemas/AuthorStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает поиск, сортировку и лимит на единственном маршруте списка', () => {
      expect(document.paths['/authors/search']).toBeUndefined();
      expect(document.paths['/authors']?.get?.parameters).toMatchObject([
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
          schema: { enum: ['fullName', 'createdAt'], default: 'fullName' },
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
      ]);
    });

    it.each([
      { method: 'post', path: '/authors', dto: 'CreateAuthorDto' },
      { method: 'patch', path: '/authors/{id}', dto: 'UpdateAuthorDto' },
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
          expect(schema).toHaveProperty('required', ['fullName']);
        } else {
          expect(schema).not.toHaveProperty('required');
        }
        expect(schema).toMatchObject({
          properties: {
            fullName: { type: 'string', pattern: '\\S' },
            comment: { type: 'string', nullable: true },
            photoId: {
              type: 'string',
              format: 'uuid',
              nullable: true,
              pattern: uuidV4Pattern,
            },
          },
        });
        expect(schema).not.toHaveProperty('properties.fullName.nullable', true);
        expect(schema).not.toHaveProperty('properties.photo');
        expect(schema).not.toHaveProperty('properties.removePhoto');
      },
    );

    it.each([
      {
        method: 'get',
        path: '/authors',
        status: 200,
        schema: { type: 'array', items: authorRef },
        errors: [403, 422],
      },
      {
        method: 'get',
        path: '/authors/stats',
        status: 200,
        schema: statsRef,
        errors: [403],
      },
      {
        method: 'get',
        path: '/authors/{id}',
        status: 200,
        schema: authorRef,
        errors: [403, 404],
      },
      {
        method: 'post',
        path: '/authors',
        status: 201,
        schema: authorRef,
        errors: [400, 403, 415, 422],
      },
      {
        method: 'patch',
        path: '/authors/{id}',
        status: 200,
        schema: authorRef,
        errors: [400, 403, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/authors/{id}',
        status: 204,
        schema: null,
        errors: [403, 404],
      },
    ] as const)(
      'описывает Bearer, статус $status и схемы ответов $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path === '/authors/{id}') {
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

    it.each(['AuthorDto', 'BookAuthorDto'])(
      'описывает все поля, допустимость null и формат дат в %s',
      (dto) => {
        const schema = document.components?.schemas?.[dto];
        expect(schema).toHaveProperty(
          'required',
          expect.arrayContaining([
            'id',
            'fullName',
            'photo',
            'comment',
            'createdAt',
            'updatedAt',
          ]),
        );
        expect(schema).toMatchObject({
          properties: {
            id: { type: 'string', format: 'uuid' },
            fullName: { type: 'string' },
            photo: { type: 'string', nullable: true },
            comment: { type: 'string', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        });
        expect(schema).not.toHaveProperty('properties.books');
        expect(schema).not.toHaveProperty('properties.photoId');
      },
    );

    it('описывает total как обязательное неотрицательное целое', () => {
      expect(document.components?.schemas?.AuthorStatsDto).toMatchObject({
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      });
    });

    it('исключает PUT из контракта', () => {
      expect(document.paths['/authors/{id}']?.put).toBeUndefined();
    });
  });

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
        expected: [removable, ...writers.slice(-1)],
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
          'sortBy must be one of the following values: fullName, createdAt',
        ),
      },
      {
        query: { sortOrder: 'desc' },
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
        .get('/authors')
        .auth(actors.user.token, { type: 'bearer' })
        .query(query)
        .expect(422, error);
    });

    it('возвращает ошибки всех неверных параметров', async () => {
      await request(api.server)
        .get('/authors')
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

  describe('GET /authors с поиском по имени', () => {
    checkReadAccess('/authors?search=Strugatsky');

    it.each(readers)(
      'для роли %s ищет подстроку без учёта регистра только в имени',
      async (role) => {
        await request(api.server)
          .get('/authors')
          .auth(actors[role].token, { type: 'bearer' })
          .query({ search: 'rUgAt' })
          .expect(200, [arkady, boris]);
      },
    );

    it('без limit возвращает все совпадения по алфавиту, в том числе после десятого', async () => {
      await request(api.server)
        .get('/authors')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Writer' })
        .expect(200, writers);
    });

    it('применяет сортировку и лимит к отфильтрованным авторам', async () => {
      await request(api.server)
        .get('/authors')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Writer', sortOrder: 'DESC', limit: 2 })
        .expect(200, writers.toReversed().slice(0, 2));
    });

    it('при одинаковой дате создания упорядочивает совпадения по ID', async () => {
      const byId = writers.toSorted((a, b) => a.id.localeCompare(b.id));
      await request(api.server)
        .get('/authors')
        .auth(actors.guest.token, { type: 'bearer' })
        .query({ search: 'Writer', sortBy: 'createdAt' })
        .expect(200, byId);
    });

    it.each(['Нет такого автора', '%', '_'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await request(api.server)
          .get('/authors')
          .auth(actors.guest.token, { type: 'bearer' })
          .query({ search })
          .expect(200, []);
      },
    );

    it('не обслуживает старый адрес поиска', async () => {
      await request(api.server)
        .get('/authors/search?q=Writer')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404);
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

    function createWithPhoto(photoId: string, name = fullName) {
      return request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: name, photoId });
    }

    afterEach(async () => {
      const authors = api.db.getRepository(Author);
      const created = await authors.findBy({ fullName });
      await authors.delete({ fullName });
      for (const { photo } of created) {
        if (photo?.startsWith('/uploads/authors/')) {
          await rm(photo.slice(1), { force: true });
        }
      }
    });

    it.each(rejectedWrites)(
      'не создаёт автора $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/authors'))
          .send({ fullName })
          .expect(error.status, error);
        await request(api.server)
          .get('/authors')
          .auth(actors.admin.token, { type: 'bearer' })
          .query({ search: fullName })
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

    it('принимает null для комментария и фотографии', async () => {
      const response = await request(api.server)
        .post('/authors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, comment: null, photoId: null })
        .expect(201);
      expect(response.body).toEqual({
        id: uuid,
        fullName,
        comment: null,
        photo: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });

    it.each([
      { role: 'user', status: 403, message: 'Admin access required' },
      { role: 'admin', status: 415, message: 'Ожидается application/json' },
    ] as const)(
      'отклоняет multipart от $role со статусом $status',
      async ({ role, status, message }) => {
        await request(api.server)
          .post('/authors')
          .auth(actors[role].token, { type: 'bearer' })
          .field('fullName', fullName)
          .attach('photo', PNG_IMAGE, 'portrait.png')
          .expect(status, { status, message, violations: {} });
      },
    );

    it.each([
      { filename: 'photo.jpg', bytes: PNG_IMAGE, type: 'image/jpeg' },
      {
        filename: 'partial.png',
        bytes: PNG_IMAGE.subarray(0, 48),
        type: 'image/png',
      },
      {
        filename: 'photo.webp',
        bytes: Buffer.from('original'),
        type: 'image/webp',
      },
      {
        filename: 'photo.gif',
        bytes: Buffer.from(
          'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
          'base64',
        ),
        type: 'image/gif',
      },
      {
        filename: 'page.html',
        bytes: Buffer.from('<p>file</p>'),
        type: 'application/octet-stream',
      },
      {
        filename: 'empty.bin',
        bytes: Buffer.alloc(0),
        type: 'application/octet-stream',
      },
    ])(
      'публикует исходные байты $filename под новым именем',
      async ({ filename, bytes, type }) => {
        const photoId = await uploadPhoto(actors.admin, bytes, filename);
        const response = await createWithPhoto(photoId).expect(201);
        const { photo } = response.body as AuthorBody;
        if (!photo) throw new Error('В ответе нет фотографии');
        expect(photo).toMatch(/^\/uploads\/authors\/[a-f0-9-]{36}\.[a-z]+$/);
        expect(photo).not.toContain(photoId);
        await request(api.server)
          .get(photo)
          .expect('Content-Type', type)
          .expect('Content-Length', String(bytes.length))
          .expect(200, bytes);
      },
    );

    it('позволяет заново использовать загрузку после исправления формы', async () => {
      const photoId = await uploadPhoto();
      await createWithPhoto(photoId, '').expect(422);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      const response = await createWithPhoto(photoId).expect(201);
      const created = response.body as AuthorBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        photo: publicPhoto(created),
        comment: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readAuthor(created.id).expect(200, created);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      await request(api.server)
        .get(publicPhoto(created))
        .expect(200, PNG_IMAGE);
    });

    it('после отката создания позволяет повторить запрос с той же загрузкой', async () => {
      const photoId = await uploadPhoto();

      await rejectDuplicateNameAtCommit(async () => {
        await createWithPhoto(photoId, neil.fullName).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
      });
      const retried = await createWithPhoto(photoId).expect(201);
      await request(api.server)
        .get(publicPhoto(retried.body))
        .expect(200, PNG_IMAGE);
    });

    it('при одновременном создании двух авторов привязывает загрузку ровно один раз', async () => {
      const photoId = await uploadPhoto();
      const original = await photoPath(photoId);
      const results = await Promise.all([
        createWithPhoto(photoId),
        createWithPhoto(photoId),
      ]);
      expect(results.map((response) => response.status).sort()).toEqual([
        201, 422,
      ]);
      expect(results.find((res) => res.status === 422)?.body).toEqual(
        validation('photoId', 'Фотография недоступна'),
      );
      await expect(access(original)).rejects.toMatchObject({ code: 'ENOENT' });
      await createWithPhoto(photoId).expect(
        422,
        validation('photoId', 'Фотография недоступна'),
      );
      const list = await request(api.server)
        .get('/authors')
        .query({ search: fullName })
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200);
      expect(list.body).toEqual([
        expect.objectContaining({
          fullName,
          photo: publicPhoto(results.find((res) => res.status === 201)?.body),
        }),
      ]);
    });

    it('при пропаже оригинала возвращает 500 и позволяет повторить создание с тем же photoId', async () => {
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      await rm(path);

      await createWithPhoto(photoId).expect(500, {
        status: 500,
        message: 'Internal server error',
        violations: {},
      });

      await writeFile(path, PNG_IMAGE, { flag: 'wx' });
      const retried = await createWithPhoto(photoId).expect(201);
      await request(api.server)
        .get(publicPhoto(retried.body))
        .expect(200, PNG_IMAGE);
    });

    it.each(['чужой', 'просроченный', 'неизвестный'] as const)(
      'одинаково отклоняет %s ID фотографии',
      async (kind) => {
        const photoId =
          kind === 'неизвестный'
            ? MISSING_ID
            : await uploadPhoto(kind === 'чужой' ? actors.user : actors.admin);
        if (kind === 'просроченный') {
          await api.db
            .getRepository(MediaFile)
            .update(photoId, { expiresAt: new Date(0) });
        }
        await createWithPhoto(photoId).expect(
          422,
          validation('photoId', 'Фотография недоступна'),
        );
      },
    );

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
        .expect(422, validation('fullName', 'Имя автора не может быть пустым'));
    });
  });

  describe('PATCH /authors/:id', () => {
    it('не изменяет автора через прежний PUT', async () => {
      await request(api.server)
        .put(`/authors/${legacyEdit.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: 'Подмена' })
        .expect(404);
      await readAuthor(legacyEdit.id).expect(200, legacyEdit);
    });

    it('проверяет право записи до валидации полей', async () => {
      await request(api.server)
        .patch(`/authors/${deniedEdit.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ fullName: null })
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
      await readAuthor(deniedEdit.id).expect(200, deniedEdit);
    });

    it('отклоняет массив вместо объекта без изменения карточки', async () => {
      await editAuthor(arrayEdit.id).send([]).expect(422);
      await readAuthor(arrayEdit.id).expect(200, arrayEdit);
    });

    it.each([
      { original: emptyEdit, fields: {} },
      {
        original: repeatedEdit,
        fields: {
          fullName: repeatedEdit.fullName,
          comment: repeatedEdit.comment,
        },
      },
      { original: alreadyCleared, fields: { photoId: null, comment: null } },
    ])(
      'обновляет updatedAt, даже когда $fields не меняют данные',
      async ({ original, fields }) => {
        try {
          const response = await editAuthor(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({ ...original, updatedAt: timestamp });
          const { updatedAt } = response.body as AuthorBody;
          expect(Date.parse(updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readAuthor(original.id).expect(200, response.body);
        } finally {
          await saveAuthors(original);
        }
      },
    );

    it.each(rejectedWrites)(
      'не изменяет автора $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(request(api.server).patch(`/authors/${forUpdate.id}`))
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
        const response = await editAuthor(original.id).send(fields).expect(200);
        expect(response.body).toEqual({
          ...original,
          ...fields,
          updatedAt: timestamp,
        });
        const { updatedAt } = response.body as Pick<AuthorBody, 'updatedAt'>;
        expect(updatedAt).not.toBe(original.updatedAt);
        await readAuthor(original.id).expect(200, response.body);
      } finally {
        await saveAuthors(original);
      }
    });

    it('сохраняет оба изменения при одновременных PATCH разных полей', async () => {
      const { id } = concurrentEdit;
      const fullName = 'Frank Herbert';
      const comment = 'Дюна';
      try {
        const responses = await Promise.all([
          editAuthor(id).send({ fullName }).expect(200),
          editAuthor(id).send({ comment }).expect(200),
        ]);
        const times = responses.map(
          ({ body }) => (body as AuthorBody).updatedAt,
        );
        expect(new Set(times).size).toBe(2);
        await readAuthor(id).expect(200, {
          ...concurrentEdit,
          fullName,
          comment,
          updatedAt: times.sort().at(-1),
        });
      } finally {
        await saveAuthors(concurrentEdit);
      }
    });

    it('отказывает гостю до проверки формата запроса и поиска автора', async () => {
      await request(api.server)
        .patch(`/authors/${MISSING_ID}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('отклоняет multipart без изменения автора', async () => {
      await editAuthor(multipartEdit.id)
        .field('fullName', 'Подмена')
        .expect(415, {
          status: 415,
          message: 'Ожидается application/json',
          violations: {},
        });
      await readAuthor(multipartEdit.id).expect(200, multipartEdit);
    });

    it('сохраняет фото при пропуске, меняет его по ID и снимает по null', async () => {
      const { id } = photoEdit;
      const first = await uploadPhoto();
      const second = await uploadPhoto();
      const firstPath = await photoPath(first);
      const secondPath = await photoPath(second);
      try {
        const initial = await editAuthor(id)
          .send({ photoId: first })
          .expect(200);
        const firstUrl = publicPhoto(initial.body);
        const kept = await editAuthor(id)
          .send({ comment: 'Новый комментарий' })
          .expect(200);
        expect(kept.body).toHaveProperty('photo', firstUrl);
        await request(api.server).get(firstUrl).expect(200, PNG_IMAGE);
        const changed = await editAuthor(id)
          .send({ photoId: second })
          .expect(200);
        const secondUrl = publicPhoto(changed.body);
        expect(secondUrl).not.toBe(firstUrl);
        await request(api.server).get(firstUrl).expect(404);
        await expect(access(firstPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await request(api.server).get(secondUrl).expect(200, PNG_IMAGE);
        const cleared = await editAuthor(id)
          .send({ photoId: null })
          .expect(200);
        expect(cleared.body).toHaveProperty('photo', null);
        await readAuthor(id).expect(200, cleared.body);
        await request(api.server)
          .get(secondUrl)
          .set('If-None-Match', '*')
          .expect(404);
        await expect(access(secondPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
      } finally {
        await saveAuthors(photoEdit);
      }
    });

    it('снимает привязку, даже если прежнее фото нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoEdit;
      try {
        const updated = await editAuthor(id)
          .send({ photoId: null })
          .expect(200);
        expect(updated.body).toHaveProperty('photo', null);
        await readAuthor(id).expect(200, updated.body);
      } finally {
        await saveAuthors(legacyPhotoEdit);
      }
    });

    it('при недоступной загрузке не изменяет имя или прежнее фото', async () => {
      const { id } = failedPhotoEdit;
      const photoId = await uploadPhoto();
      try {
        const saved = await editAuthor(id).send({ photoId }).expect(200);
        await editAuthor(id)
          .send({ fullName: 'Подмена', photoId: MISSING_ID })
          .expect(422, validation('photoId', 'Фотография недоступна'));
        await readAuthor(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editAuthor(id).send({ photoId: null });
        await saveAuthors(failedPhotoEdit);
      }
    });

    it('при пропаже оригинала возвращает 500 и позволяет повторить PATCH с тем же photoId', async () => {
      const { id } = missingOriginalEdit;
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      await rm(path);
      try {
        await editAuthor(id).send({ photoId, comment: 'Подмена' }).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
        await readAuthor(id).expect(200, missingOriginalEdit);

        await writeFile(path, PNG_IMAGE, { flag: 'wx' });
        const retried = await editAuthor(id).send({ photoId }).expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editAuthor(id).send({ photoId: null });
        await saveAuthors(missingOriginalEdit);
      }
    });

    it('при отказе БД сохраняет прежнее фото и позволяет повторить замену с тем же ID', async () => {
      const { id } = rolledBackEdit;
      const previous = await uploadPhoto();
      const next = await uploadPhoto();
      const saved = await editAuthor(id)
        .send({ photoId: previous })
        .expect(200);
      const before = new Set(await readdir('uploads/authors'));
      try {
        await rejectDuplicateNameAtCommit(async () => {
          await editAuthor(id)
            .send({ fullName: neil.fullName, photoId: next })
            .expect(500, {
              status: 500,
              message: 'Internal server error',
              violations: {},
            });
        });
        await readAuthor(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
        expect(new Set(await readdir('uploads/authors'))).toEqual(before);
        await request(api.server).get(`/files/${next}`).expect(404);
        const retried = await editAuthor(id)
          .send({ photoId: next })
          .expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editAuthor(id).send({ photoId: null });
        await saveAuthors(rolledBackEdit);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await editAuthor(original.id)
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await readAuthor(original.id).expect(200, original);
      },
    );

    it.each(missingIds)('сообщает об отсутствии автора с ID %s', async (id) => {
      await editAuthor(id)
        .send({ fullName: 'Новое имя' })
        .expect(404, notFound(id));
    });

    it('проверяет существование автора до получения временного файла', async () => {
      await editAuthor(MISSING_ID)
        .send({ photoId: MISSING_ID })
        .expect(404, notFound(MISSING_ID));
    });
  });

  it.each(sharedPhotos)(
    'сохраняет общий файл до снятия последней привязки ($operation)',
    async ({ operation, photo, first, second }) => {
      await mkdir('uploads/authors', { recursive: true });
      await writeFile(photo.slice(1), PNG_IMAGE);
      try {
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        if (operation === 'удаление карточки') {
          await request(api.server)
            .delete(`/authors/${first.id}`)
            .auth(actors.admin.token, { type: 'bearer' })
            .expect(204);
        } else {
          const photoId = operation === 'замена' ? await uploadPhoto() : null;
          await editAuthor(first.id).send({ photoId }).expect(200);
        }

        const remaining = await readAuthor(second.id).expect(200);
        expect(remaining.body).toHaveProperty('photo', photo);
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        await editAuthor(second.id).send({ photoId: null }).expect(200);
        await request(api.server).get(photo).expect(404);
      } finally {
        if (operation === 'замена') {
          await editAuthor(first.id).send({ photoId: null });
        }
        await saveAuthors(first, second);
        await rm(photo.slice(1), { force: true });
      }
    },
  );

  describe('DELETE /authors/:id', () => {
    it('при отказе БД на COMMIT сохраняет автора и его фотографию', async () => {
      const { id } = rolledBackDelete;
      const photoId = await uploadPhoto();
      // Отложенный внешний ключ позволяет выполнить DELETE, но отклоняет COMMIT.
      await api.db.query(`CREATE TABLE test_author_reference (
        author_id uuid REFERENCES "author" ("id") DEFERRABLE INITIALLY DEFERRED
      )`);
      try {
        await api.db.query('INSERT INTO test_author_reference VALUES ($1)', [
          id,
        ]);
        const saved = await editAuthor(id).send({ photoId }).expect(200);
        const url = publicPhoto(saved.body);

        await request(api.server)
          .delete(`/authors/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readAuthor(id).expect(200, saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
      } finally {
        await api.db.query('DROP TABLE test_author_reference');
        await editAuthor(id).send({ photoId: null });
        await saveAuthors(rolledBackDelete);
      }
    });

    it('удаляет автора, даже если его фото нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoDelete;
      try {
        await request(api.server)
          .delete(`/authors/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readAuthor(id).expect(404, notFound(id));
      } finally {
        await saveAuthors(legacyPhotoDelete);
      }
    });

    it('закрывает публичный доступ к фотографии после удаления автора', async () => {
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      try {
        const saved = await editAuthor(photoDelete.id)
          .send({ photoId })
          .expect(200);
        const url = publicPhoto(saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await request(api.server)
          .delete(`/authors/${photoDelete.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await request(api.server).get(url).expect(404);
        await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      } finally {
        await saveAuthors(photoDelete);
      }
    });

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
        const response = await request(api.server)
          .delete(`/authors/${removable.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        expect(response.headers).not.toHaveProperty('content-type');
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
          .expect(204, '');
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
