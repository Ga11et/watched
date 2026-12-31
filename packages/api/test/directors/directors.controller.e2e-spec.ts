import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import { Director } from '../../src/directors/entities/director.entity';
import { MediaFile } from '../../src/files/entities/media-file.entity';
import { Movie } from '../../src/movies/entities/movie.entity';
import { UserMovie } from '../../src/user-lists/entities/user-movie.entity';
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

interface DirectorBody {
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

function director(
  fullName: string,
  fields: Partial<DirectorBody> = {},
): DirectorBody {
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
    message: `Режиссёр с ID ${id} не найден`,
    violations: {},
  };
}

function validation(field: string, message: string) {
  return { status: 422, message, violations: { [field]: message } };
}

describe('DirectorsController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveAdmin: Actor;
  let demotedAdmin: Actor;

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
    {
      reason: 'после отзыва прав администратора',
      authorize: (test: request.Test) =>
        test.auth(demotedAdmin.token, { type: 'bearer' }),
      error: { status: 403, message: 'Admin access required', violations: {} },
    },
    ...(['user', 'guest'] as const).map((role) => ({
      reason: `с ролью ${role}`,
      authorize: (test: request.Test) =>
        test.auth(actors[role].token, { type: 'bearer' }),
      error: { status: 403, message: 'Admin access required', violations: {} },
    })),
  ].map((row, index) => ({
    ...row,
    forUpdate: director(`Protected edit ${index}`),
    forDelete: director(`Protected delete ${index}`),
  }));
  const missingIds = [MISSING_ID, 'not-a-uuid'];

  const agnes = director('Agnes Varda', {
    comment: 'Coen упоминается только в комментарии',
    createdAt: '2019-01-01T00:00:00.000Z',
  });
  const joel = director('Joel Coen', {
    comment: 'Братья Коэн',
    createdAt: '2022-01-01T00:00:00.000Z',
    updatedAt: '2022-01-01T00:00:00.000Z',
  });
  const ethan = director('Ethan Coen', {
    createdAt: '2018-01-01T00:00:00.000Z',
  });
  const wong = director('Wong Kar-wai', {
    createdAt: '2021-01-01T00:00:00.000Z',
    updatedAt: '2021-01-01T00:00:00.000Z',
  });
  const linked = director('Greta Gerwig');
  const soloId = randomUUID();
  const sharedId = randomUUID();
  const rollbackMovieId = randomUUID();
  const userMovieId = randomUUID();
  const matches = Array.from({ length: 11 }, (_, i) =>
    director(`Sample ${String(i + 1).padStart(2, '0')}`),
  );
  const removable = director('Zhang Yimou');
  const editable = director('F. Coppola', { comment: 'Прежний комментарий' });
  const clearComment = director('Ingmar Bergman', { comment: 'Убрать' });
  const keepComment = director('F. Lang', { comment: 'Сохранить' });
  const photoEdit = director('Hayao Miyazaki');
  const failedPhotoEdit = director('Hirokazu Koreeda');
  const missingOriginalEdit = director('Gus Van Sant');
  const rolledBackEdit = director('Ida Lupino');
  const legacyPhotoEdit = director('Lina Wertmüller', {
    photo: '/uploads/legacy/wertmuller.png',
  });
  const photoDelete = director('George Lucas');
  const rolledBackDelete = director('Sofia Coppola');
  const legacyPhotoDelete = director('Ken Loach', {
    photo: '/uploads/legacy/loach.png',
  });
  const multipartEdit = director('Michael Mann');
  const legacyEdit = director('Luc Besson');
  const deniedEdit = director('Jane Campion');
  const arrayEdit = director('Tim Burton');
  const emptyEdit = director('Federico Fellini');
  const repeatedEdit = director('Jim Jarmusch', { comment: 'Без изменений' });
  const alreadyCleared = director('Orson Welles');
  const concurrentEdit = director('F. Truffaut');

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
      reason: 'обратную связь с фильмами в теле',
      fields: { moviesManyToMany: [{ id: sharedId }] },
      error: validation(
        'moviesManyToMany',
        'property moviesManyToMany should not exist',
      ),
    },
    {
      reason: 'запись даты изменения',
      fields: { updatedAt: joel.updatedAt },
      error: validation('updatedAt', 'property updatedAt should not exist'),
    },
    {
      reason: 'путь к фотографии в JSON',
      fields: { photo: '/uploads/directors/other.png' },
      error: validation('photo', 'property photo should not exist'),
    },
    {
      reason: 'URL вместо ID фотографии',
      fields: { photoId: 'https://example.com/image.jpg' },
      error: validation('photoId', 'photoId must be a UUID'),
    },
    {
      reason: 'UUID другой версии в photoId',
      fields: { photoId: '00000000-0000-1000-8000-000000000001' },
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
      error: validation('fullName', 'Имя режиссёра не может быть пустым'),
    })),
  ].map((row, index) => ({
    ...row,
    original: director(`Validation ${index}`, { comment: 'Исходный' }),
  }));
  const sharedPhotos = ['замена', 'снятие', 'удаление карточки'].map(
    (operation, index) => {
      const photo = `/uploads/directors/${randomUUID()}.png`;
      return {
        operation,
        photo,
        first: director(`Legacy ${index} A`, { photo }),
        second: director(`Legacy ${index} B`, { photo }),
      };
    },
  );
  const catalog = [
    ...sharedPhotos.flatMap(({ first, second }) => [first, second]),
    agnes,
    joel,
    ethan,
    wong,
    linked,
    concurrentEdit,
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
    emptyEdit,
    repeatedEdit,
    alreadyCleared,
    ...matches.toReversed(),
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
  ];

  async function saveDirectors(...items: DirectorBody[]) {
    await api.db.getRepository(Director).upsert(
      items.map((item) => ({
        ...item,
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      })),
      ['id'],
    );
  }

  async function saveMovies() {
    await api.db.getRepository(Movie).save([
      { id: soloId, title: 'Один режиссёр', directors: [{ id: linked.id }] },
      {
        id: sharedId,
        title: 'Два режиссёра',
        directors: [{ id: linked.id }, { id: joel.id }],
      },
      {
        id: rollbackMovieId,
        title: 'Трудности перевода',
        directors: [{ id: rolledBackDelete.id }],
      },
    ]);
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
    demotedAdmin = await createActor(api, {
      username: 'demoted_admin',
      role: UserRole.ADMIN,
    });
    await api.db.getRepository(User).update(demotedAdmin.id, {
      role: UserRole.USER,
    });
    await saveDirectors(...catalog);
    await saveMovies();
    await api.db.getRepository(UserMovie).insert({
      id: userMovieId,
      userId: actors.user.id,
      movieId: sharedId,
      rating: 90,
    });
  });

  afterAll(async () => {
    await api?.close();
  });

  function get(path: string, role: keyof Actors = 'user') {
    return request(api.server)
      .get(path)
      .auth(actors[role].token, { type: 'bearer' })
      .expect('Content-Type', /application\/json/);
  }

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

  function readDirector(id: string, role: keyof Actors = 'guest') {
    return get(`/directors/${id}`, role);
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
    const { photo } = body as DirectorBody;
    if (!photo) throw new Error('В ответе нет фотографии');
    expect(photo).toMatch(/^\/uploads\/directors\/[a-f0-9-]{36}\.png$/);
    return photo;
  }

  function editDirector(id: string) {
    return request(api.server)
      .patch(`/directors/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function rejectDuplicateNameAtCommit(write: () => Promise<void>) {
    // PostgreSQL проверяет уникальность имени только на COMMIT.
    await api.db
      .query(`ALTER TABLE "director" ADD CONSTRAINT test_reject_director_write
        UNIQUE ("fullName") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await write();
    } finally {
      await api.db.query(
        'ALTER TABLE "director" DROP CONSTRAINT test_reject_director_write',
      );
    }
  }

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  describe('OpenAPI режиссёров', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const directorRef = { $ref: '#/components/schemas/DirectorDto' };
    const statsRef = { $ref: '#/components/schemas/DirectorStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает поиск, сортировку и лимит на единственном маршруте списка', () => {
      expect(document.paths['/directors/search']).toBeUndefined();
      expect(document.paths['/directors']?.get?.parameters).toMatchObject([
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
      { method: 'post', path: '/directors', dto: 'CreateDirectorDto' },
      { method: 'patch', path: '/directors/{id}', dto: 'UpdateDirectorDto' },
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
        path: '/directors',
        status: 200,
        schema: { type: 'array', items: directorRef },
        errors: [403, 422],
      },
      {
        method: 'get',
        path: '/directors/stats',
        status: 200,
        schema: statsRef,
        errors: [403],
      },
      {
        method: 'get',
        path: '/directors/{id}',
        status: 200,
        schema: directorRef,
        errors: [403, 404],
      },
      {
        method: 'post',
        path: '/directors',
        status: 201,
        schema: directorRef,
        errors: [400, 403, 415, 422],
      },
      {
        method: 'patch',
        path: '/directors/{id}',
        status: 200,
        schema: directorRef,
        errors: [400, 403, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/directors/{id}',
        status: 204,
        schema: null,
        errors: [403, 404],
      },
    ] as const)(
      'описывает Bearer, статус $status и схемы ответов $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path === '/directors/{id}') {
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

    it.each(['DirectorDto', 'MovieDirectorDto'])(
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
        expect(schema).not.toHaveProperty('properties.moviesManyToMany');
        expect(schema).not.toHaveProperty('properties.movies');
        expect(schema).not.toHaveProperty('properties.photoId');
      },
    );

    it('описывает режиссёров фильма отдельной схемой MovieDirectorDto', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.Movie).toHaveProperty(
        'properties.directors',
        expect.objectContaining({
          type: 'array',
          items: { $ref: '#/components/schemas/MovieDirectorDto' },
        }),
      );
      const director = schemas?.MovieDirectorDto;
      const fields =
        director && 'properties' in director ? director.properties : {};
      expect(Object.keys(fields ?? {}).sort()).toEqual([
        'comment',
        'createdAt',
        'fullName',
        'id',
        'photo',
        'updatedAt',
      ]);
    });

    it('описывает total как обязательное неотрицательное целое', () => {
      expect(document.components?.schemas?.DirectorStatsDto).toMatchObject({
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      });
    });

    it('исключает PUT из контракта', () => {
      expect(document.paths['/directors/{id}']?.put).toBeUndefined();
    });
  });

  describe('GET /directors', () => {
    checkReadAccess('/directors');

    it.each(readers)('возвращает весь справочник для роли %s', async (role) => {
      const response = await get('/directors', role).expect(200);
      expectCatalog(response.body);
    });

    it.each([
      {
        order: 'по имени по умолчанию',
        query: { limit: 1 },
        expected: [agnes],
      },
      {
        order: 'по имени по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        expected: [agnes, ethan],
      },
      {
        order: 'по имени по убыванию',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        expected: [removable, wong],
      },
      {
        order: 'по дате без указания направления',
        query: { sortBy: 'createdAt', limit: 2 },
        expected: [ethan, agnes],
      },
      {
        order: 'по дате по убыванию',
        query: { sortBy: 'createdAt', sortOrder: 'DESC', limit: 2 },
        expected: [joel, wong],
      },
    ])(
      'ограничивает выдачу после сортировки $order',
      async ({ query, expected }) => {
        await get('/directors', 'guest').query(query).expect(200, expected);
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
      ...['comment', ['fullName', 'createdAt']].map((sortBy) => ({
        query: { sortBy },
        error: validation(
          'sortBy',
          'sortBy must be one of the following values: fullName, createdAt',
        ),
      })),
      ...['desc', ['ASC', 'DESC']].map((sortOrder) => ({
        query: { sortOrder },
        error: validation(
          'sortOrder',
          'sortOrder must be one of the following values: ASC, DESC',
        ),
      })),
      {
        query: { q: 'Sample' },
        error: validation('q', 'property q should not exist'),
      },
      {
        query: { search: ['Joel', 'Ethan'] },
        error: validation('search', 'search must be a string'),
      },
      {
        query: { search: '   ' },
        error: validation('search', 'Строка поиска не может быть пустой'),
      },
    ])('отклоняет недопустимые параметры $query', async ({ query, error }) => {
      await get('/directors').query(query).expect(422, error);
    });

    it('возвращает ошибки всех неверных параметров', async () => {
      await get('/directors', 'admin')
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

  describe('GET /directors/stats', () => {
    checkReadAccess('/directors/stats');

    it.each(readers)(
      'возвращает точное число режиссёров для роли %s',
      async (role) => {
        await get('/directors/stats', role).expect(200, {
          total: catalog.length,
        });
      },
    );
  });

  describe('GET /directors с поиском по имени', () => {
    checkReadAccess('/directors?search=Coen');

    it.each(readers)(
      'для роли %s ищет подстроку без учёта регистра только в имени',
      async (role) => {
        await get('/directors', role)
          .query({ search: 'oEn' })
          .expect(200, [ethan, joel]);
      },
    );

    it('без limit возвращает все совпадения по алфавиту, в том числе после десятого', async () => {
      await get('/directors').query({ search: 'Sample' }).expect(200, matches);
    });

    it('применяет сортировку и лимит к отфильтрованным режиссёрам', async () => {
      await get('/directors')
        .query({ search: 'Sample', sortOrder: 'DESC', limit: 2 })
        .expect(200, matches.toReversed().slice(0, 2));
    });

    it('при одинаковой дате создания упорядочивает совпадения по ID', async () => {
      const byId = matches.toSorted((a, b) => a.id.localeCompare(b.id));
      await get('/directors', 'guest')
        .query({ search: 'Sample', sortBy: 'createdAt' })
        .expect(200, byId);
    });

    it.each(['Нет такого режиссёра', '%', '_'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await get('/directors', 'guest').query({ search }).expect(200, []);
      },
    );

    it('не выделяет для поиска отдельный маршрут', async () => {
      await get('/directors/search?q=Sample').expect(404);
    });
  });

  describe('GET /directors/:id', () => {
    checkReadAccess(`/directors/${joel.id}`);

    it.each(readers)(
      'для роли %s возвращает карточку без обратной ссылки на фильмы',
      async (role) => {
        await readDirector(joel.id, role).expect(200, joel);
      },
    );

    it.each(readers.flatMap((role) => missingIds.map((id) => ({ role, id }))))(
      'для роли $role сообщает об отсутствии режиссёра с ID $id',
      async ({ role, id }) => {
        await readDirector(id, role).expect(404, notFound(id));
      },
    );
  });

  describe('POST /directors', () => {
    const fullName = 'Кристофер Нолан';
    const comment = 'Режиссёр и сценарист';

    function createWithPhoto(photoId: string, name = fullName) {
      return request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: name, photoId });
    }

    afterEach(async () => {
      const directors = api.db.getRepository(Director);
      const created = await directors.findBy({ fullName });
      await directors.delete({ fullName });
      for (const { photo } of created) {
        if (photo?.startsWith('/uploads/directors/')) {
          await rm(photo.slice(1), { force: true });
        }
      }
    });

    it.each(rejectedWrites)(
      'не создаёт режиссёра $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/directors'))
          .send({ fullName })
          .expect(error.status, error);
        await get('/directors', 'admin')
          .query({ search: fullName })
          .expect(200, []);
      },
    );

    it('проверяет права гостя до валидации пустого тела', async () => {
      await request(api.server)
        .post('/directors')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('возвращает ошибку 400 при некорректном JSON', async () => {
      const response = await request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .type('json')
        .send('{"fullName":')
        .expect(400);
      const message: unknown = expect.stringMatching(/\S/);
      expect(response.body).toEqual({ status: 400, message, violations: {} });
    });

    it('сохраняет созданного администратором режиссёра с комментарием', async () => {
      const response = await request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, comment })
        .expect(201);
      const created = response.body as DirectorBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        comment,
        photo: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readDirector(created.id).expect(200, created);
    });

    it('включает нового режиссёра в поиск по части имени на кириллице', async () => {
      const created = await request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName })
        .expect(201);
      await get('/directors')
        .query({ search: 'нОЛа' })
        .expect(200, [created.body]);
    });

    it('принимает null для комментария и фотографии', async () => {
      const response = await request(api.server)
        .post('/directors')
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
          .post('/directors')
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
        const { photo } = response.body as DirectorBody;
        if (!photo) throw new Error('В ответе нет фотографии');
        expect(photo).toMatch(/^\/uploads\/directors\/[a-f0-9-]{36}\.[a-z]+$/);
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
      const original = await photoPath(photoId);
      await request(api.server).get(`/${original}`).expect(404);
      await createWithPhoto(photoId, '').expect(422);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      const response = await createWithPhoto(photoId).expect(201);
      const created = response.body as DirectorBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        photo: publicPhoto(created),
        comment: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await readDirector(created.id).expect(200, created);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      await expect(access(original)).rejects.toMatchObject({ code: 'ENOENT' });
      await request(api.server)
        .get(publicPhoto(created))
        .expect(200, PNG_IMAGE);
    });

    it('после отката создания позволяет повторить запрос с той же загрузкой', async () => {
      const photoId = await uploadPhoto();

      await mkdir('uploads/directors', { recursive: true });
      const before = new Set(await readdir('uploads/directors'));
      await rejectDuplicateNameAtCommit(async () => {
        await createWithPhoto(photoId, joel.fullName).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
      });
      expect(new Set(await readdir('uploads/directors'))).toEqual(before);
      const retried = await createWithPhoto(photoId).expect(201);
      await request(api.server)
        .get(publicPhoto(retried.body))
        .expect(200, PNG_IMAGE);
    });

    it('при одновременном создании двух режиссёров привязывает загрузку ровно один раз', async () => {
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
      const list = await get('/directors')
        .query({ search: fullName })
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
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, ...fields })
        .expect(422, error);
    });

    it('возвращает нарушения обоих полей с первой ошибкой в message', async () => {
      await request(api.server)
        .post('/directors')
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
          .post('/directors')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(body)
          .expect(422, validation('fullName', 'fullName must be a string'));
      },
    );

    it.each(['', '   '])('отклоняет пустое имя %j', async (value) => {
      await request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: value })
        .expect(
          422,
          validation('fullName', 'Имя режиссёра не может быть пустым'),
        );
    });
  });

  describe('PATCH /directors/:id', () => {
    it('не изменяет режиссёра через прежний PUT', async () => {
      await request(api.server)
        .put(`/directors/${legacyEdit.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .field('removePhoto', 'true')
        .expect(404);
      await readDirector(legacyEdit.id).expect(200, legacyEdit);
    });

    it('проверяет право записи до валидации полей', async () => {
      await request(api.server)
        .patch(`/directors/${deniedEdit.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ fullName: null })
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
      await readDirector(deniedEdit.id).expect(200, deniedEdit);
    });

    it('отклоняет массив вместо объекта без изменения карточки', async () => {
      await editDirector(arrayEdit.id).send([]).expect(422);
      await readDirector(arrayEdit.id).expect(200, arrayEdit);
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
          const response = await editDirector(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({ ...original, updatedAt: timestamp });
          const updated = response.body as DirectorBody;
          expect(Date.parse(updated.updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readDirector(original.id).expect(200, response.body);
        } finally {
          await saveDirectors(original);
        }
      },
    );

    it.each(rejectedWrites)(
      'не изменяет режиссёра $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(request(api.server).patch(`/directors/${forUpdate.id}`))
          .send({ fullName: 'Подмена' })
          .expect(error.status, error);
        await readDirector(forUpdate.id).expect(200, forUpdate);
      },
    );

    it.each([
      {
        result: 'меняет имя и комментарий',
        original: editable,
        fields: {
          fullName: 'Francis Ford Coppola',
          comment: 'Новый комментарий',
        },
      },
      {
        result: 'сохраняет пропущенный комментарий',
        original: keepComment,
        fields: { fullName: 'Fritz Lang' },
      },
      {
        result: 'очищает комментарий по null и сохраняет имя',
        original: clearComment,
        fields: { comment: null },
      },
    ])('по запросу администратора $result', async ({ original, fields }) => {
      try {
        const response = await editDirector(original.id)
          .send(fields)
          .expect(200);
        expect(response.body).toEqual({
          ...original,
          ...fields,
          updatedAt: timestamp,
        });
        const { updatedAt } = response.body as Pick<DirectorBody, 'updatedAt'>;
        expect(Date.parse(updatedAt)).toBeGreaterThan(
          Date.parse(original.updatedAt),
        );
        await readDirector(original.id).expect(200, response.body);
      } finally {
        await saveDirectors(original);
      }
    });

    it('сохраняет оба изменения при одновременных PATCH разных полей', async () => {
      const { id } = concurrentEdit;
      const fullName = 'François Truffaut';
      const comment = 'Новая волна';
      try {
        const responses = await Promise.all([
          editDirector(id).send({ fullName }).expect(200),
          editDirector(id).send({ comment }).expect(200),
        ]);
        const times = responses.map(
          ({ body }) => (body as DirectorBody).updatedAt,
        );
        expect(new Set(times).size).toBe(2);
        await readDirector(id).expect(200, {
          ...concurrentEdit,
          fullName,
          comment,
          updatedAt: times.sort().at(-1),
        });
      } finally {
        await saveDirectors(concurrentEdit);
      }
    });

    it('отказывает гостю до проверки формата запроса и поиска режиссёра', async () => {
      await request(api.server)
        .patch(`/directors/${MISSING_ID}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('отклоняет multipart с removePhoto и сохраняет прежнюю фотографию', async () => {
      const { id } = multipartEdit;
      const photoId = await uploadPhoto();
      try {
        const saved = await editDirector(id).send({ photoId }).expect(200);
        await editDirector(id)
          .field('fullName', 'Подмена')
          .field('removePhoto', 'true')
          .expect(415, {
            status: 415,
            message: 'Ожидается application/json',
            violations: {},
          });
        await readDirector(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDirector(id).send({ photoId: null });
        await saveDirectors(multipartEdit);
      }
    });

    it('сохраняет фото при пропуске, меняет его по ID и снимает по null', async () => {
      const { id } = photoEdit;
      const first = await uploadPhoto();
      const second = await uploadPhoto();
      const firstPath = await photoPath(first);
      const secondPath = await photoPath(second);
      try {
        const initial = await editDirector(id)
          .send({ photoId: first })
          .expect(200);
        const firstUrl = publicPhoto(initial.body);
        const kept = await editDirector(id)
          .send({ comment: 'Новый комментарий' })
          .expect(200);
        expect(kept.body).toHaveProperty('photo', firstUrl);
        await request(api.server).get(firstUrl).expect(200, PNG_IMAGE);
        const changed = await editDirector(id)
          .send({ photoId: second })
          .expect(200);
        const secondUrl = publicPhoto(changed.body);
        expect(changed.body).toEqual({
          ...photoEdit,
          photo: secondUrl,
          comment: 'Новый комментарий',
          updatedAt: timestamp,
        });
        await readDirector(id).expect(200, changed.body);
        expect(secondUrl).not.toBe(firstUrl);
        await request(api.server).get(firstUrl).expect(404);
        await expect(access(firstPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await request(api.server).get(secondUrl).expect(200, PNG_IMAGE);
        const cleared = await editDirector(id)
          .send({ photoId: null })
          .expect(200);
        expect(cleared.body).toHaveProperty('photo', null);
        await readDirector(id).expect(200, cleared.body);
        await request(api.server)
          .get(secondUrl)
          .set('If-None-Match', '*')
          .expect(404);
        await expect(access(secondPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
      } finally {
        await saveDirectors(photoEdit);
      }
    });

    it('снимает привязку, даже если прежнее фото нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoEdit;
      try {
        const updated = await editDirector(id)
          .send({ photoId: null })
          .expect(200);
        expect(updated.body).toHaveProperty('photo', null);
        await readDirector(id).expect(200, updated.body);
      } finally {
        await saveDirectors(legacyPhotoEdit);
      }
    });

    it('при недоступной загрузке не изменяет имя или прежнее фото', async () => {
      const { id } = failedPhotoEdit;
      const photoId = await uploadPhoto();
      try {
        const saved = await editDirector(id).send({ photoId }).expect(200);
        await editDirector(id)
          .send({ fullName: 'Подмена', photoId: MISSING_ID })
          .expect(422, validation('photoId', 'Фотография недоступна'));
        await readDirector(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDirector(id).send({ photoId: null });
        await saveDirectors(failedPhotoEdit);
      }
    });

    it('при пропаже оригинала возвращает 500 и позволяет повторить PATCH с тем же photoId', async () => {
      const { id } = missingOriginalEdit;
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      await rm(path);
      try {
        await editDirector(id)
          .send({ photoId, comment: 'Подмена' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readDirector(id).expect(200, missingOriginalEdit);

        await writeFile(path, PNG_IMAGE, { flag: 'wx' });
        const retried = await editDirector(id).send({ photoId }).expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDirector(id).send({ photoId: null });
        await saveDirectors(missingOriginalEdit);
      }
    });

    it('при отказе БД сохраняет прежнее фото и позволяет повторить замену с тем же ID', async () => {
      const { id } = rolledBackEdit;
      const previous = await uploadPhoto();
      const next = await uploadPhoto();
      const saved = await editDirector(id)
        .send({ photoId: previous })
        .expect(200);
      const before = new Set(await readdir('uploads/directors'));
      try {
        await rejectDuplicateNameAtCommit(async () => {
          await editDirector(id)
            .send({ fullName: joel.fullName, photoId: next })
            .expect(500, {
              status: 500,
              message: 'Internal server error',
              violations: {},
            });
        });
        await readDirector(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
        expect(new Set(await readdir('uploads/directors'))).toEqual(before);
        await request(api.server).get(`/files/${next}`).expect(404);
        const retried = await editDirector(id)
          .send({ photoId: next })
          .expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDirector(id).send({ photoId: null });
        await saveDirectors(rolledBackEdit);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await editDirector(original.id)
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await readDirector(original.id).expect(200, original);
      },
    );

    it.each(missingIds)(
      'сообщает об отсутствии режиссёра с ID %s',
      async (id) => {
        await editDirector(id)
          .send({ fullName: 'Новое имя' })
          .expect(404, notFound(id));
      },
    );

    it('проверяет существование режиссёра до получения временного файла', async () => {
      await editDirector(MISSING_ID)
        .send({ photoId: MISSING_ID })
        .expect(404, notFound(MISSING_ID));
    });
  });

  it.each(sharedPhotos)(
    'сохраняет общий файл до снятия последней привязки ($operation)',
    async ({ operation, photo, first, second }) => {
      await mkdir('uploads/directors', { recursive: true });
      await writeFile(photo.slice(1), PNG_IMAGE);
      try {
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        if (operation === 'удаление карточки') {
          await request(api.server)
            .delete(`/directors/${first.id}`)
            .auth(actors.admin.token, { type: 'bearer' })
            .expect(204);
        } else {
          const photoId = operation === 'замена' ? await uploadPhoto() : null;
          await editDirector(first.id).send({ photoId }).expect(200);
        }

        const remaining = await readDirector(second.id).expect(200);
        expect(remaining.body).toHaveProperty('photo', photo);
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        await editDirector(second.id).send({ photoId: null }).expect(200);
        await request(api.server).get(photo).expect(404);
      } finally {
        if (operation === 'замена') {
          await editDirector(first.id).send({ photoId: null });
        }
        await saveDirectors(first, second);
        await rm(photo.slice(1), { force: true });
      }
    },
  );

  describe('DELETE /directors/:id', () => {
    it('при отказе БД на COMMIT сохраняет режиссёра, фотографию и связь с фильмом', async () => {
      const { id } = rolledBackDelete;
      const photoId = await uploadPhoto();
      // Отложенный внешний ключ позволяет выполнить DELETE, но отклоняет COMMIT.
      await api.db.query(`CREATE TABLE test_director_reference (
        director_id uuid REFERENCES "director" ("id") DEFERRABLE INITIALLY DEFERRED
      )`);
      try {
        await api.db.query('INSERT INTO test_director_reference VALUES ($1)', [
          id,
        ]);
        const saved = await editDirector(id).send({ photoId }).expect(200);
        const url = publicPhoto(saved.body);

        await request(api.server)
          .delete(`/directors/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readDirector(id).expect(200, saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        const movie = await get(`/movies/${rollbackMovieId}`).expect(200);
        expect(movie.body).toHaveProperty('directors', [saved.body]);
      } finally {
        await api.db.query('DROP TABLE test_director_reference');
        await editDirector(id).send({ photoId: null });
        await saveDirectors(rolledBackDelete);
      }
    });

    it('удаляет режиссёра, даже если его фото нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoDelete;
      try {
        await request(api.server)
          .delete(`/directors/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readDirector(id).expect(404, notFound(id));
      } finally {
        await saveDirectors(legacyPhotoDelete);
      }
    });

    it('закрывает публичный доступ к фотографии после удаления режиссёра', async () => {
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      try {
        const saved = await editDirector(photoDelete.id)
          .send({ photoId })
          .expect(200);
        const url = publicPhoto(saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await request(api.server)
          .delete(`/directors/${photoDelete.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readDirector(photoDelete.id).expect(
          404,
          notFound(photoDelete.id),
        );
        await request(api.server).get(url).expect(404);
        await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      } finally {
        await saveDirectors(photoDelete);
      }
    });

    it.each(rejectedWrites)(
      'не удаляет режиссёра $reason',
      async ({ authorize, error, forDelete }) => {
        await authorize(
          request(api.server).delete(`/directors/${forDelete.id}`),
        ).expect(error.status, error);
        await readDirector(forDelete.id).expect(200, forDelete);
      },
    );

    it('удаляет режиссёра по запросу администратора и возвращает пустое тело', async () => {
      try {
        const response = await request(api.server)
          .delete(`/directors/${removable.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        expect(response.headers).not.toHaveProperty('content-type');
        await readDirector(removable.id).expect(404, notFound(removable.id));
      } finally {
        await saveDirectors(removable);
      }
    });

    it('убирает режиссёра из всех фильмов, сохраняя фильмы, второго режиссёра и личную запись', async () => {
      const solo = await get(`/movies/${soloId}`).expect(200);
      const shared = await get(`/movies/${sharedId}`).expect(200);
      expect(solo.body).toHaveProperty('directors', [linked]);
      expect(shared.body).toHaveProperty(
        'directors',
        expect.arrayContaining([linked, joel]),
      );
      try {
        await request(api.server)
          .delete(`/directors/${linked.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readDirector(linked.id).expect(404, notFound(linked.id));
        const soloAfter = await get(`/movies/${soloId}`).expect(200);
        const sharedAfter = await get(`/movies/${sharedId}`).expect(200);
        expect(soloAfter.body).toMatchObject({
          id: soloId,
          title: 'Один режиссёр',
          directors: [],
        });
        expect(sharedAfter.body).toMatchObject({
          id: sharedId,
          title: 'Два режиссёра',
          directors: [joel],
        });
        await get('/movies').query({ directorId: linked.id }).expect(200, []);
        await get('/movies')
          .query({ directorId: joel.id })
          .expect(200, [sharedAfter.body]);
        const personal = await get(`/user-movies/${userMovieId}`).expect(200);
        expect(personal.body).toMatchObject({
          id: userMovieId,
          userId: actors.user.id,
          rating: 90,
        });
        expect(personal.body).toHaveProperty('movie', sharedAfter.body);
      } finally {
        await saveDirectors(linked);
        await saveMovies();
      }
    });

    it.each(missingIds)(
      'сообщает об отсутствии режиссёра с ID %s',
      async (id) => {
        await request(api.server)
          .delete(`/directors/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(404, notFound(id));
      },
    );
  });
});
