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

const readers = ['guest', 'user', 'admin'] as const;
const missingMovies = [MISSING_ID, 'not-a-uuid'];
const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);
const uuid: unknown = expect.stringMatching(
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
);

function movieNotFound(id: string) {
  return { status: 404, message: `Фильм с ID ${id} не найден`, violations: {} };
}

function violation(field: string, message: string, detail = message) {
  return { status: 422, message, violations: { [field]: detail } };
}

const posterUnavailable = violation('posterId', 'Постер недоступен');
const directorsMissing = violation(
  'directorIds',
  'Произошла ошибка при обработке режиссёров фильма',
  'Один или несколько режиссёров не найдены',
);
const internalError = {
  status: 500,
  message: 'Internal server error',
  violations: {},
};
const inUse = {
  status: 409,
  message: 'Фильм используется в пользовательских списках',
  violations: {},
};
const forbidden = {
  status: 403,
  message: 'Admin access required',
  violations: {},
};
const unsupported = {
  status: 415,
  message: 'Ожидается application/json',
  violations: {},
};

function byId(a: { id: string }, b: { id: string }) {
  return a.id.localeCompare(b.id);
}

function director(fullName: string, comment: string | null = null): Director {
  return {
    id: randomUUID(),
    fullName,
    photo: null,
    comment,
    createdAt: new Date('2020-01-01T00:00:00.000Z'),
    updatedAt: new Date('2020-01-01T00:00:00.000Z'),
  };
}

function directorBody(director: Director) {
  return {
    id: director.id,
    fullName: director.fullName,
    photo: director.photo,
    comment: director.comment,
    createdAt: director.createdAt.toISOString(),
    updatedAt: director.updatedAt.toISOString(),
  };
}

interface MovieBody {
  id: string;
  title: string;
  genre: string | null;
  releaseYear: number | null;
  poster: string | null;
  directors: ReturnType<typeof directorBody>[];
  createdAt: string;
  updatedAt: string;
}

function movie(title: string, fields: Partial<MovieBody> = {}): MovieBody {
  return {
    id: randomUUID(),
    title,
    genre: null,
    releaseYear: null,
    poster: null,
    directors: [],
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    ...fields,
  };
}

describe('MoviesController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactive: Actor;
  let demoted: Actor;

  const joel = director('Джоэл Коэн', 'Режиссёр и сценарист');
  const ethan = director('Итан Коэн');
  const lana = director('Лана Вачовски');
  const coens = [joel, ethan].map(directorBody).sort(byId);
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const fargo = movie('Fargo', {
    genre: 'Crime',
    releaseYear: 1996,
    directors: [directorBody(joel)],
    createdAt: new Date(start - 1).toISOString(),
  });
  const noCountry = movie('No Country for Old Men', {
    genre: 'Thriller',
    releaseYear: 2007,
    directors: coens,
    createdAt: new Date(start).toISOString(),
  });
  const macbeth = movie('The Tragedy of Macbeth', {
    genre: 'Drama',
    releaseYear: 2021,
    directors: [directorBody(joel)],
    createdAt: new Date(end - 1).toISOString(),
  });
  const nextMonth = movie('Future', {
    genre: 'Fargo',
    createdAt: new Date(end).toISOString(),
  });
  const series = Array.from({ length: 11 }, (_, i) =>
    movie(`Cycle ${String(i + 1).padStart(2, '0')}`),
  );
  const catalog = [
    fargo,
    noCountry,
    macbeth,
    nextMonth,
    ...series.toReversed(),
  ];

  // У каждого сценария записи своя карточка, подготовленная до запуска тестов.
  function editable(title: string, fields: Partial<MovieBody> = {}) {
    const original = movie(title, {
      genre: 'Драма',
      releaseYear: 1999,
      directors: [directorBody(ethan)],
      ...fields,
    });
    catalog.push(original);
    return original;
  }

  const noSession = [
    {
      reason: 'без токена',
      token: () => undefined,
      message: 'Authorization token required',
    },
    {
      reason: 'с неверным токеном',
      token: () => 'invalid-token',
      message: 'Invalid token',
    },
    {
      reason: 'с истёкшим токеном',
      token: () => expiredToken(actors.admin),
      message: 'Token expired',
    },
    {
      reason: 'с токеном отключённого администратора',
      token: () => inactive.token,
      message: 'User not found or inactive',
    },
  ].map((row) => ({ ...row, status: 401 }));
  const deniedWrites = [
    ...noSession,
    {
      reason: 'для пользователя',
      token: () => actors.user.token,
      ...forbidden,
    },
    { reason: 'для гостя', token: () => actors.guest.token, ...forbidden },
    {
      reason: 'после отзыва прав администратора',
      token: () => demoted.token,
      ...forbidden,
    },
  ].map((row, i) => ({
    ...row,
    forUpdate: editable(`Запрет правки ${i}`),
    forDelete: editable(`Запрет удаления ${i}`),
  }));

  const pair = [ethan, lana].map(directorBody).sort(byId);
  const activeUse = editable('В активном списке', { directors: pair });
  const inactiveUse = editable('В неактивном списке', { directors: pair });
  const activeEntry = randomUUID();
  const inactiveEntry = randomUUID();

  async function saveMovies(...items: MovieBody[]) {
    const movies = api.db.getRepository(Movie);
    const entities = items.map((item) =>
      movies.create({
        ...item,
        directors: item.directors.map(({ id }) => ({ id })),
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      }),
    );
    await movies.save(entities);
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    inactive = await createActor(api, {
      username: 'former',
      role: UserRole.ADMIN,
    });
    demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });
    const users = api.db.getRepository(User);
    await users.update(inactive.id, { isActive: false });
    await users.update(demoted.id, { role: UserRole.USER });
    const directors = api.db.getRepository(Director);
    await directors.save([joel, ethan, lana]);
    await saveMovies(...catalog);
    await api.db.getRepository(UserMovie).insert([
      {
        userId: actors.user.id,
        movieId: fargo.id,
        rating: 0,
        watchedAt: now,
        comment: 'Личный отзыв',
      },
      { userId: actors.admin.id, movieId: fargo.id, rating: 95 },
      { userId: actors.admin.id, movieId: noCountry.id, rating: null },
      {
        id: activeEntry,
        userId: actors.user.id,
        movieId: activeUse.id,
        rating: 0,
        watchedAt: now,
        comment: 'Просмотр',
      },
      {
        id: inactiveEntry,
        userId: inactive.id,
        movieId: inactiveUse.id,
        rating: 100,
        watchedAt: now,
        comment: 'Просмотр',
      },
    ]);
    await mkdir('uploads/movies', { recursive: true });
  });

  afterAll(async () => {
    await api?.close();
  });

  function expectDenied(
    test: request.Test,
    access: (typeof noSession)[number],
  ) {
    const { status, message } = access;
    const token = access.token();
    const pending =
      token === undefined ? test : test.auth(token, { type: 'bearer' });
    return pending.expect(status, { status, message, violations: {} });
  }

  function checkReadAccess(path: string) {
    it.each(noSession)('возвращает 401 $reason', (access) =>
      expectDenied(request(api.server).get(path), access),
    );
  }

  function get(path: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(path)
      .auth(actors[role].token, { type: 'bearer' });
  }

  function readMovie(id: string, role: keyof Actors = 'guest') {
    return get(`/movies/${id}`, role);
  }

  function post() {
    return request(api.server)
      .post('/movies')
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function patch(id: string) {
    return request(api.server)
      .patch(`/movies/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function remove(id: string) {
    return request(api.server)
      .delete(`/movies/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function upload(actor = actors.admin, filename = 'poster.png') {
    const response = await request(api.server)
      .post('/files')
      .auth(actor.token, { type: 'bearer' })
      .attach('file', PNG_IMAGE, filename)
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function originalPath(id: string) {
    const file = await api.db.getRepository(MediaFile).findOneByOrFail({ id });
    return file.path;
  }

  function poster(body: unknown) {
    const { poster } = body as MovieBody;
    if (!poster) throw new Error('В ответе нет постера');
    expect(poster).toMatch(/^\/uploads\/movies\/[a-f0-9-]{36}\.png$/);
    return poster;
  }

  async function withMovie(original: MovieBody, action: () => Promise<void>) {
    try {
      await action();
    } finally {
      const current = await api.db
        .getRepository(Movie)
        .findOneBy({ id: original.id });
      await saveMovies(original);
      if (
        current?.poster?.startsWith('/uploads/movies/') &&
        current.poster !== original.poster
      ) {
        await rm(current.poster.slice(1), { force: true });
      }
    }
  }

  async function rejectDuplicateTitleAtCommit(action: () => Promise<void>) {
    await api.db
      .query(`ALTER TABLE "movie" ADD CONSTRAINT test_reject_duplicate_title
      UNIQUE ("title") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await action();
    } finally {
      await api.db.query(
        'ALTER TABLE "movie" DROP CONSTRAINT test_reject_duplicate_title',
      );
    }
  }

  describe('OpenAPI Movies', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const movieRef = { $ref: '#/components/schemas/Movie' };
    const statsRef = { $ref: '#/components/schemas/MovieStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает все фильтры, порядок по умолчанию и лимит', () => {
      expect(document.paths['/movies']?.get?.parameters).toMatchObject([
        {
          name: 'search',
          in: 'query',
          required: false,
          schema: { type: 'string', pattern: '\\S' },
        },
        {
          name: 'directorId',
          in: 'query',
          required: false,
          schema: { type: 'string', format: 'uuid', pattern: uuidV4Pattern },
        },
        {
          name: 'sortBy',
          in: 'query',
          required: false,
          schema: {
            enum: ['title', 'genre', 'releaseYear', 'createdAt'],
            default: 'createdAt',
          },
        },
        {
          name: 'sortOrder',
          in: 'query',
          required: false,
          schema: { enum: ['ASC', 'DESC'] },
          description:
            'По умолчанию DESC по дате добавления. Если задан sortBy, по умолчанию ASC',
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
      { method: 'post', path: '/movies', dto: 'CreateMovieDto' },
      { method: 'patch', path: '/movies/{id}', dto: 'UpdateMovieDto' },
    ] as const)(
      'описывает только допустимые поля JSON, обязательность и null в $dto',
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
        if (method === 'post') {
          expect(schema).toHaveProperty('required', ['title']);
        } else {
          expect(schema).not.toHaveProperty('required');
        }
        expect(schema).toMatchObject({
          additionalProperties: false,
          properties: {
            title: { type: 'string', pattern: '\\S' },
            genre: { type: 'string', nullable: true },
            releaseYear: {
              type: 'integer',
              nullable: true,
              minimum: -2147483648,
              maximum: 2147483647,
            },
            posterId: {
              type: 'string',
              format: 'uuid',
              nullable: true,
              pattern: uuidV4Pattern,
            },
            directorIds: {
              type: 'array',
              uniqueItems: true,
              items: {
                type: 'string',
                format: 'uuid',
                pattern: uuidV4Pattern,
              },
            },
          },
        });
        const fields =
          schema && 'properties' in schema ? schema.properties : undefined;
        expect(Object.keys(fields ?? {}).sort()).toEqual([
          'directorIds',
          'genre',
          'posterId',
          'releaseYear',
          'title',
        ]);
        expect(schema).not.toHaveProperty('properties.title.nullable', true);
        expect(schema).not.toHaveProperty(
          'properties.directorIds.nullable',
          true,
        );
      },
    );

    it.each([
      {
        method: 'get',
        path: '/movies',
        status: 200,
        schema: { type: 'array', items: movieRef },
        errors: [422],
      },
      {
        method: 'get',
        path: '/movies/stats',
        status: 200,
        schema: statsRef,
        errors: [],
      },
      {
        method: 'get',
        path: '/movies/{id}',
        status: 200,
        schema: movieRef,
        errors: [404],
      },
      {
        method: 'post',
        path: '/movies',
        status: 201,
        schema: movieRef,
        errors: [400, 415, 422],
      },
      {
        method: 'patch',
        path: '/movies/{id}',
        status: 200,
        schema: movieRef,
        errors: [400, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/movies/{id}',
        status: 204,
        schema: null,
        errors: [404, 409],
      },
    ] as const)(
      'описывает Bearer, роли, статус $status и ошибки $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        expect(operation?.description).toContain(
          method === 'get' ? 'GUEST, USER и ADMIN' : 'ADMIN',
        );
        if (path === '/movies/{id}') {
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
        for (const code of [401, 403, ...errors, 500]) {
          expect(responses?.[code]).toHaveProperty('content', {
            'application/json': { schema: errorRef },
          });
        }
      },
    );

    it.each(['Movie', 'UserListMovieDto'])(
      'описывает все поля фильма в %s без данных личной записи',
      (dto) => {
        const schema = document.components?.schemas?.[dto];
        const fields =
          schema && 'properties' in schema ? schema.properties : undefined;
        expect(Object.keys(fields ?? {}).sort()).toEqual(
          Object.keys(fargo).sort(),
        );
        expect(schema).toHaveProperty(
          'required',
          expect.arrayContaining(Object.keys(fargo)),
        );
        expect(schema).toMatchObject({
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            genre: { type: 'string', nullable: true },
            releaseYear: { type: 'integer', nullable: true },
            poster: { type: 'string', nullable: true },
            directors: {
              type: 'array',
              items: { $ref: '#/components/schemas/MovieDirectorDto' },
            },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        });
      },
    );

    it('выделяет отдельную схему вложенного фильма в личных списках', () => {
      expect(document.components?.schemas?.UserMovie).toHaveProperty(
        'properties.movie.$ref',
        '#/components/schemas/UserListMovieDto',
      );
    });

    it('ограничивает статистику двумя обязательными счётчиками', () => {
      const schema = document.components?.schemas?.MovieStatsDto;
      const fields =
        schema && 'properties' in schema ? schema.properties : undefined;
      expect(Object.keys(fields ?? {}).sort()).toEqual(['thisMonth', 'total']);
      expect(schema).toMatchObject({
        required: ['total', 'thisMonth'],
        properties: {
          total: { type: 'integer', minimum: 0 },
          thisMonth: { type: 'integer', minimum: 0 },
        },
      });
      expect(schema).toHaveProperty(
        'properties.thisMonth.description',
        expect.stringMatching(/createdAt.*UTC/),
      );
    });

    it('исключает прежний PUT', () => {
      expect(document.paths['/movies/{id}']?.put).toBeUndefined();
    });
  });

  describe('GET /movies', () => {
    checkReadAccess('/movies');
    describe('с параметром search', () =>
      checkReadAccess('/movies?search=Fargo'));

    it.each(readers)(
      'для %s возвращает весь каталог по дате добавления и ID без данных личных списков',
      async (role) => {
        const expected = catalog.toSorted(
          (a, b) => b.createdAt.localeCompare(a.createdAt) || byId(a, b),
        );
        await get('/movies', role).expect(200, expected);
      },
    );

    it.each(readers)(
      'для %s ищет подстроку без учёта регистра только в названии',
      async (role) => {
        await get('/movies', role)
          .query({ search: 'aRgO' })
          .expect(200, [fargo]);
      },
    );

    it.each(['%', '_', 'Совпадений нет'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await get('/movies').query({ search }).expect(200, []);
      },
    );

    it('без limit возвращает все совпадения, включая одиннадцатое', async () => {
      await get('/movies')
        .query({ search: 'Cycle', sortBy: 'title', sortOrder: 'ASC' })
        .expect(200, series);
    });

    it('для одинаковых значений применяет порядок по ID до limit', async () => {
      await get('/movies')
        .query({ search: 'Cycle', sortOrder: 'DESC', limit: 3 })
        .expect(200, series.toSorted(byId).slice(0, 3));
    });

    it('возвращает только фильмы выбранного режиссёра со всеми соавторами', async () => {
      await get('/movies')
        .query({ directorId: joel.id })
        .expect(200, [macbeth, noCountry, fargo]);
    });

    it('возвращает пустой список для отсутствующего режиссёра', async () => {
      await get('/movies', 'user')
        .query({ directorId: MISSING_ID })
        .expect(200, []);
    });

    it.each([
      { query: { sortBy: 'title' }, first: fargo },
      { query: { sortBy: 'createdAt' }, first: fargo },
      { query: { sortOrder: 'ASC' }, first: fargo },
      { query: { sortBy: 'title', sortOrder: 'ASC' }, first: fargo },
      { query: { sortBy: 'releaseYear', sortOrder: 'DESC' }, first: macbeth },
      { query: { sortBy: 'createdAt', sortOrder: 'ASC' }, first: fargo },
      { query: { sortBy: 'genre', sortOrder: 'DESC' }, first: noCountry },
      {
        query: { search: 'o', sortBy: 'title', sortOrder: 'DESC' },
        first: macbeth,
      },
      { query: { search: 'country' }, first: noCountry },
    ])(
      'применяет limit к фильмам после directorId и $query',
      async ({ query, first }) => {
        await get('/movies')
          .query({ directorId: joel.id, ...query, limit: 1 })
          .expect(200, [first]);
      },
    );

    it.each([
      {
        query: { limit: '0' },
        error: violation('limit', 'limit must not be less than 1'),
      },
      ...['-1', 'abc', '1abc', '2.5', '1e2', '', ['1', '2']].map((limit) => ({
        query: { limit },
        error: violation('limit', 'limit must be an integer number'),
      })),
      {
        query: { limit: '9007199254740992' },
        error: violation(
          'limit',
          'limit must not be greater than 9007199254740991',
        ),
      },
      ...['unknown', ['title', 'genre']].map((sortBy) => ({
        query: { sortBy },
        error: violation(
          'sortBy',
          'sortBy must be one of the following values: title, genre, releaseYear, createdAt',
        ),
      })),
      ...['desc', ['ASC', 'DESC']].map((sortOrder) => ({
        query: { sortOrder },
        error: violation(
          'sortOrder',
          'sortOrder must be one of the following values: ASC, DESC',
        ),
      })),
      ...['', 'not-a-uuid', [joel.id, ethan.id]].map((directorId) => ({
        query: { directorId },
        error: violation('directorId', 'directorId must be a UUID'),
      })),
      {
        query: { q: 'Fargo' },
        error: violation('q', 'property q should not exist'),
      },
      {
        query: { search: ['a', 'b'] },
        error: violation('search', 'search must be a string'),
      },
      {
        query: { search: '   ' },
        error: violation('search', 'Строка поиска не может быть пустой'),
      },
    ])('отклоняет недопустимые параметры $query', async ({ query, error }) => {
      await get('/movies', 'user').query(query).expect(422, error);
    });

    it('возвращает нарушения всех неверных параметров', async () => {
      await get('/movies', 'admin')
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

  describe('GET /movies/stats', () => {
    checkReadAccess('/movies/stats');
    it.each(readers)(
      'для %s считает добавления с начала месяца UTC до начала следующего',
      async (role) => {
        await get('/movies/stats', role).expect(200, {
          total: catalog.length,
          thisMonth: 2,
        });
      },
    );
  });

  describe('GET /movies/:id', () => {
    checkReadAccess(`/movies/${fargo.id}`);

    it.each(readers)(
      'для %s возвращает фильм с режиссёром без рейтинга, даты просмотра и отзыва',
      async (role) => {
        await readMovie(fargo.id, role).expect(200, fargo);
      },
    );

    it.each(missingMovies)('возвращает 404 для ID %s', async (id) => {
      await readMovie(id).expect(404, movieNotFound(id));
    });
  });

  const invalidFields = [
    ...Object.entries({
      directorId: joel.id,
      directors: [{ id: joel.id }],
      rating: 90,
      watchedAt: '2025-01-01T10:00:00.000Z',
      comment: 'Личный отзыв',
      id: MISSING_ID,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      poster: '/uploads/movies/other.jpg',
      removePoster: true,
    }).map(([field, value]) => ({
      reason: `лишнее поле ${field}`,
      data: { [field]: value },
      error: violation(field, `property ${field} should not exist`),
    })),
    ...[42, null, ['Название']].map((title) => ({
      reason: `нестроковое название ${JSON.stringify(title)}`,
      data: { title },
      error: violation('title', 'title must be a string'),
    })),
    ...['', '   '].map((title) => ({
      reason: `пустое название ${JSON.stringify(title)}`,
      data: { title },
      error: violation('title', 'Название не может быть пустым'),
    })),
    {
      reason: 'нестроковый жанр',
      data: { genre: false },
      error: violation('genre', 'genre must be a string'),
    },
    ...['1998', 1998.5, false].map((releaseYear) => ({
      reason: `нецелочисленный год ${JSON.stringify(releaseYear)}`,
      data: { releaseYear },
      error: violation('releaseYear', 'releaseYear must be an integer number'),
    })),
    {
      reason: 'год за пределами integer',
      data: { releaseYear: 2147483648 },
      error: violation(
        'releaseYear',
        'releaseYear must not be greater than 2147483647',
      ),
    },
    ...['/uploads/movies/other.png', 'https://example.com/image.jpg', ''].map(
      (posterId) => ({
        reason: `недопустимый posterId ${JSON.stringify(posterId)}`,
        data: { posterId },
        error: violation('posterId', 'posterId must be a UUID'),
      }),
    ),
    ...[null, joel.id].map((directorIds) => ({
      reason: `значение ${directorIds} вместо массива режиссёров`,
      data: { directorIds },
      error: violation('directorIds', 'directorIds must be an array'),
    })),
    {
      reason: 'неверный UUID режиссёра',
      data: { directorIds: ['not-a-uuid'] },
      error: violation(
        'directorIds',
        'each value in directorIds must be a UUID',
      ),
    },
    ...[
      [joel.id, joel.id],
      [joel.id, joel.id.toUpperCase()],
    ].map((directorIds) => ({
      reason: `повтор ID режиссёра ${directorIds.join(', ')}`,
      data: { directorIds },
      error: violation(
        'directorIds',
        "All directorIds's elements must be unique",
      ),
    })),
    {
      reason: 'ссылку на отсутствующего режиссёра среди существующих',
      data: { directorIds: [joel.id, MISSING_ID] },
      error: directorsMissing,
    },
  ];

  describe('POST /movies', () => {
    const title = '  The Big Lebowski  ';

    async function expectCreated(
      response: request.Response,
      fields: Partial<MovieBody> = {},
    ) {
      const created = response.body as MovieBody;
      expect(created).toEqual({
        id: uuid,
        title,
        genre: null,
        releaseYear: null,
        poster: null,
        directors: [],
        createdAt: timestamp,
        updatedAt: timestamp,
        ...fields,
      });
      await readMovie(created.id).expect(200, created);
    }

    afterEach(async () => {
      const movies = api.db.getRepository(Movie);
      const created = await movies.findBy({ title });
      await movies.delete({ title });
      for (const { poster } of created) {
        if (poster?.startsWith('/uploads/movies/')) {
          await rm(poster.slice(1), { force: true });
        }
      }
    });

    it.each(deniedWrites)(
      'отклоняет создание $reason с кодом $status',
      async (access) => {
        await expectDenied(
          request(api.server).post('/movies').send({ title }),
          access,
        );
        await get('/movies').query({ search: title }).expect(200, []);
      },
    );

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/movies')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, forbidden);
    });

    it.each([
      { role: 'user', error: forbidden },
      { role: 'guest', error: forbidden },
      { role: 'admin', error: unsupported },
    ] as const)(
      'отклоняет multipart от $role до сохранения постера',
      async ({ role, error }) => {
        const before = await readdir('uploads/movies');
        await request(api.server)
          .post('/movies')
          .auth(actors[role].token, { type: 'bearer' })
          .field('title', title)
          .attach('poster', PNG_IMAGE, 'poster.png')
          .expect(error.status, error);
        await get('/movies').query({ search: title }).expect(200, []);
        expect(await readdir('uploads/movies')).toEqual(before);
      },
    );

    it('возвращает 400 при ошибке разбора JSON', async () => {
      await post()
        .type('json')
        .send('{"title":')
        .expect(400)
        .expect(({ body }) => {
          const message: unknown = expect.stringMatching(/\S/);
          expect(body).toEqual({
            status: 400,
            message,
            violations: {},
          });
        });
    });

    it.each([
      { scenario: 'с сохранением пробелов в названии', data: {}, fields: {} },
      {
        scenario: 'с явными null и []',
        data: {
          genre: null,
          releaseYear: null,
          posterId: null,
          directorIds: [],
        },
        fields: {},
      },
      {
        scenario: 'с нулевым годом',
        data: { releaseYear: 0 },
        fields: { releaseYear: 0 },
      },
      {
        scenario: 'с двумя режиссёрами',
        data: { directorIds: [joel.id.toUpperCase(), ethan.id] },
        fields: { directors: coens },
      },
    ])('создаёт фильм $scenario', async ({ data, fields }) => {
      const response = await post()
        .send({ title, ...data })
        .expect(201);
      await expectCreated(response, fields);
    });

    it('публикует постер под новым именем и возвращает полную карточку', async () => {
      const posterId = await upload();
      const path = await originalPath(posterId);
      await get(`/files/${posterId}`, 'admin').expect(404);
      await get(`/${path}`, 'admin').expect(404);
      const response = await post()
        .send({
          title,
          genre: 'Комедия',
          releaseYear: 1998,
          directorIds: [joel.id, ethan.id],
          posterId,
        })
        .expect(201);
      const url = poster(response.body);
      expect(url).not.toContain(posterId);
      await expectCreated(response, {
        genre: 'Комедия',
        releaseYear: 1998,
        poster: url,
        directors: coens,
      });
      await request(api.server)
        .get(url)
        .expect('Content-Type', 'image/png')
        .expect(200, PNG_IMAGE);
      await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      await post().send({ title, posterId }).expect(422, posterUnavailable);
    });

    it('не использует расширение активного содержимого из имени загрузки', async () => {
      const posterId = await upload(actors.admin, 'page.html');
      const response = await post().send({ title, posterId }).expect(201);
      const { poster: url } = response.body as MovieBody;
      if (!url) throw new Error('В ответе нет постера');
      expect(url).toMatch(/^\/uploads\/movies\/[a-f0-9-]{36}\.bin$/);
      await request(api.server)
        .get(url)
        .expect('Content-Type', 'application/octet-stream')
        .expect(200, PNG_IMAGE);
    });

    it('требует строковое название', async () => {
      await post()
        .send({})
        .expect(422, violation('title', 'title must be a string'));
    });

    it.each(invalidFields)('отклоняет $reason', async ({ data, error }) => {
      await post()
        .send({ title, ...data })
        .expect(422, error);
      await get('/movies').query({ search: title }).expect(200, []);
    });

    it('возвращает оба лишних поля под их именами', async () => {
      await post()
        .send({ title, extra: 1, other: 2 })
        .expect(422, {
          status: 422,
          message: 'property extra should not exist',
          violations: {
            extra: 'property extra should not exist',
            other: 'property other should not exist',
          },
        });
    });

    it('возвращает только первую ошибку для повторяющегося неверного UUID', async () => {
      await post()
        .send({ title, directorIds: ['bad', 'bad'] })
        .expect(
          422,
          violation('directorIds', 'each value in directorIds must be a UUID'),
        );
    });

    it.each(['чужой', 'просроченный', 'неизвестный'] as const)(
      'одинаково отклоняет %s ID постера',
      async (kind) => {
        const posterId =
          kind === 'неизвестный'
            ? MISSING_ID
            : await upload(kind === 'чужой' ? actors.user : actors.admin);
        if (kind === 'просроченный') {
          await api.db
            .getRepository(MediaFile)
            .update(posterId, { expiresAt: new Date(0) });
        }
        await post().send({ title, posterId }).expect(422, posterUnavailable);
        await get('/movies').query({ search: title }).expect(200, []);
      },
    );

    it.each(['INSERT', 'COMMIT'])(
      'сохраняет загрузку при проверке режиссёров на %s и позволяет исправить запрос',
      async (stage) => {
        const posterId = await upload();
        const before = await readdir('uploads/movies');
        if (stage === 'COMMIT') {
          await api.db.query(`ALTER TABLE "movie_directors" ALTER CONSTRAINT
            "movie_directors_directorId_fkey" DEFERRABLE INITIALLY DEFERRED`);
        }
        try {
          await post()
            .send({ title, directorIds: [ethan.id, MISSING_ID], posterId })
            .expect(422, directorsMissing);
        } finally {
          if (stage === 'COMMIT') {
            await api.db.query(`ALTER TABLE "movie_directors" ALTER CONSTRAINT
              "movie_directors_directorId_fkey" NOT DEFERRABLE`);
          }
        }
        expect(await readdir('uploads/movies')).toEqual(before);
        await get('/movies').query({ search: title }).expect(200, []);
        const retried = await post()
          .send({ title, directorIds: [ethan.id], posterId })
          .expect(201);
        await expectCreated(retried, {
          directors: [directorBody(ethan)],
          poster: poster(retried.body),
        });
      },
    );

    it('при одновременном создании двух фильмов привязывает загрузку ровно один раз', async () => {
      const posterId = await upload();
      const results = await Promise.all([
        post().send({ title, posterId }),
        post().send({ title, posterId }),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([201, 422]);
      expect(results.find(({ status }) => status === 422)?.body).toEqual(
        posterUnavailable,
      );
      const created = results.find(({ status }) => status === 201)
        ?.body as MovieBody;
      await get('/movies').query({ search: title }).expect(200, [created]);
      await request(api.server).get(poster(created)).expect(200, PNG_IMAGE);
    });

    it('при отказе на COMMIT удаляет копию и позволяет повторить создание с тем же posterId', async () => {
      const posterId = await upload();
      const before = await readdir('uploads/movies');
      await rejectDuplicateTitleAtCommit(async () => {
        await post()
          .send({ title: fargo.title, posterId, directorIds: [lana.id] })
          .expect(500, internalError);
      });
      expect(await readdir('uploads/movies')).toEqual(before);
      await get('/movies').query({ search: fargo.title }).expect(200, [fargo]);
      const retried = await post().send({ title, posterId }).expect(201);
      await request(api.server)
        .get(poster(retried.body))
        .expect(200, PNG_IMAGE);
    });
  });

  describe('PATCH /movies/:id', () => {
    const legacy = editable('Прежний PUT');
    const invalidArray = editable('Без массива');
    const denied = editable('Отказ до валидации');
    const keepPoster = editable('Сохранить постер');
    const replacePoster = editable('Заменить постер');
    const clearPoster = editable('Снять постер');
    const invalidDirector = editable('Отказ по связи');
    const missingFile = editable('Утеря оригинала');
    const rollback = editable('Откат изменения');
    const competingEdits = editable('Совместные правки');
    const competingPosters = editable('Одновременная смена постера');
    const foreignPath = editable('Чужой каталог', {
      poster: '/uploads/legacy/other.png',
    });

    async function expectUpdated(
      response: request.Response,
      original: MovieBody,
      changes: Partial<MovieBody>,
    ) {
      const updated = response.body as MovieBody;
      expect(updated).toEqual({
        ...original,
        ...changes,
        updatedAt: timestamp,
      });
      expect(Date.parse(updated.updatedAt)).toBeGreaterThan(
        Date.parse(original.updatedAt),
      );
      await readMovie(original.id).expect(200, updated);
    }

    it.each(deniedWrites)(
      'отклоняет правку $reason с кодом $status и сохраняет исходную карточку',
      async (access) => {
        const original = access.forUpdate;
        await expectDenied(
          request(api.server)
            .patch(`/movies/${original.id}`)
            .send({ title: 'Подмена' }),
          access,
        );
        await readMovie(original.id).expect(200, original);
      },
    );

    it('не изменяет фильм через прежний PUT', async () => {
      await request(api.server)
        .put(`/movies/${legacy.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ title: 'Подмена' })
        .expect(404);
      await readMovie(legacy.id).expect(200, legacy);
    });

    it('проверяет право на запись до валидации полей', async () => {
      await request(api.server)
        .patch(`/movies/${denied.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ title: null })
        .expect(403, forbidden);
      await readMovie(denied.id).expect(200, denied);
    });

    it.each([
      {
        role: 'guest',
        error: forbidden,
        original: editable('Multipart гостя'),
      },
      {
        role: 'user',
        error: forbidden,
        original: editable('Multipart пользователя'),
      },
      {
        role: 'admin',
        error: unsupported,
        original: editable('Multipart администратора'),
      },
    ] as const)(
      'отклоняет multipart от $role без изменения фильма',
      async ({ role, error, original }) => {
        await request(api.server)
          .patch(`/movies/${original.id}`)
          .auth(actors[role].token, { type: 'bearer' })
          .field('removePoster', 'true')
          .attach('poster', PNG_IMAGE, 'poster.png')
          .expect(error.status, error);
        await readMovie(original.id).expect(200, original);
      },
    );

    it('отклоняет массив вместо объекта', async () => {
      await patch(invalidArray.id).send([]).expect(422);
      await readMovie(invalidArray.id).expect(200, invalidArray);
    });

    it.each([
      {
        scenario: 'при пустом объекте',
        original: editable('Пустой PATCH'),
        data: {},
        changes: {},
      },
      {
        scenario: 'при прежних значениях',
        original: editable('Без изменений'),
        data: {
          title: 'Без изменений',
          releaseYear: 1999,
          directorIds: [ethan.id.toUpperCase()],
        },
        changes: {},
      },
      {
        scenario: 'при повторном снятии постера',
        original: editable('Без постера'),
        data: { posterId: null },
        changes: {},
      },
      {
        scenario: 'при замене всех режиссёров и названия',
        original: editable('До переименования'),
        data: { title: 'The Matrix', directorIds: [lana.id] },
        changes: { title: 'The Matrix', directors: [directorBody(lana)] },
      },
      {
        scenario: 'при сохранении прежней связи и добавлении второй',
        original: editable('Ещё один режиссёр'),
        data: { directorIds: [ethan.id, lana.id] },
        changes: { directors: pair },
      },
      {
        scenario: 'при снятии связей по []',
        original: editable('Снять связи', { directors: pair }),
        data: { directorIds: [] },
        changes: { directors: [] },
      },
      {
        scenario: 'при нулевом годе и пустой строке жанра',
        original: editable('Нулевой год'),
        data: { releaseYear: 0, genre: '' },
        changes: { releaseYear: 0, genre: '' },
      },
    ])(
      'возвращает полную карточку и обновляет updatedAt $scenario',
      async ({ original, data, changes }) => {
        await withMovie(original, async () => {
          const response = await patch(original.id).send(data).expect(200);
          await expectUpdated(response, original, changes);
          await readMovie(noCountry.id).expect(200, noCountry);
          await get(`/directors/${ethan.id}`).expect(200, directorBody(ethan));
        });
      },
    );

    it.each(
      invalidFields.map((row, i) => ({
        ...row,
        original: editable(`Валидация ${i}`),
      })),
    )(
      'отклоняет $reason без частичного обновления фильма',
      async ({ data, error, original }) => {
        await patch(original.id)
          .send({ title: 'Не сохранять', ...data })
          .expect(422, error);
        await readMovie(original.id).expect(200, original);
      },
    );

    it.each(missingMovies)(
      'возвращает 404 для ID %s до получения постера и проверки связей',
      async (id) => {
        await patch(id)
          .send({ posterId: MISSING_ID, directorIds: [MISSING_ID] })
          .expect(404, movieNotFound(id));
      },
    );

    it('по null очищает жанр и год, сохраняя пропущенные связи и постер', async () => {
      await withMovie(keepPoster, async () => {
        const saved = await patch(keepPoster.id)
          .send({ posterId: await upload() })
          .expect(200);
        const response = await patch(keepPoster.id)
          .send({ genre: null, releaseYear: null })
          .expect(200);
        await expectUpdated(response, saved.body as MovieBody, {
          genre: null,
          releaseYear: null,
        });
        await request(api.server)
          .get(poster(saved.body))
          .expect(200, PNG_IMAGE);
      });
    });

    it('заменяет постер по ID и закрывает доступ по прежнему адресу', async () => {
      await withMovie(replacePoster, async () => {
        const saved = await patch(replacePoster.id)
          .send({ posterId: await upload() })
          .expect(200);
        const posterId = await upload();
        const path = await originalPath(posterId);
        const response = await patch(replacePoster.id)
          .send({ posterId })
          .expect(200);
        const url = poster(response.body);
        expect(url).not.toBe(poster(saved.body));
        await expectUpdated(response, saved.body as MovieBody, { poster: url });
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await request(api.server).get(poster(saved.body)).expect(404);
        await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      });
    });

    it('снимает постер по null и закрывает публичный доступ к нему', async () => {
      await withMovie(clearPoster, async () => {
        const saved = await patch(clearPoster.id)
          .send({ posterId: await upload() })
          .expect(200);
        const response = await patch(clearPoster.id)
          .send({ posterId: null })
          .expect(200);
        await expectUpdated(response, saved.body as MovieBody, {
          poster: null,
        });
        await request(api.server).get(poster(saved.body)).expect(404);
      });
    });

    it('сохраняет результат PATCH при ошибке очистки пути вне каталога постеров', async () => {
      await withMovie(foreignPath, async () => {
        const response = await patch(foreignPath.id)
          .send({ posterId: null })
          .expect(200);
        await expectUpdated(response, foreignPath, { poster: null });
      });
    });

    it.each(
      ['чужой', 'просроченный', 'неизвестный', 'использованный'].map(
        (kind) => ({
          kind,
          original: editable(`Недоступный постер ${kind}`),
        }),
      ),
    )(
      'отклоняет $kind posterId без потери карточки, связей и изображения',
      async ({ kind, original }) => {
        await withMovie(original, async () => {
          const used = await upload();
          const saved = await patch(original.id)
            .send({ posterId: used })
            .expect(200);
          let posterId = MISSING_ID;
          if (kind === 'использованный') posterId = used;
          if (kind === 'чужой') posterId = await upload(actors.user);
          if (kind === 'просроченный') {
            posterId = await upload();
            await api.db
              .getRepository(MediaFile)
              .update(posterId, { expiresAt: new Date(0) });
          }
          await patch(original.id)
            .send({ title: 'Подмена', directorIds: [], posterId })
            .expect(422, posterUnavailable);
          await readMovie(original.id).expect(200, saved.body);
          await request(api.server)
            .get(poster(saved.body))
            .expect(200, PNG_IMAGE);
        });
      },
    );

    it('при неизвестном режиссёре сохраняет старый постер и загрузку для повтора', async () => {
      await withMovie(invalidDirector, async () => {
        const saved = await patch(invalidDirector.id)
          .send({ posterId: await upload() })
          .expect(200);
        const posterId = await upload();
        const before = await readdir('uploads/movies');
        await patch(invalidDirector.id)
          .send({
            title: 'Подмена',
            directorIds: [lana.id, MISSING_ID],
            posterId,
          })
          .expect(422, directorsMissing);
        expect(await readdir('uploads/movies')).toEqual(before);
        await readMovie(invalidDirector.id).expect(200, saved.body);
        await request(api.server)
          .get(poster(saved.body))
          .expect(200, PNG_IMAGE);
        const retried = await patch(invalidDirector.id)
          .send({ posterId, directorIds: [lana.id] })
          .expect(200);
        await expectUpdated(retried, saved.body as MovieBody, {
          poster: poster(retried.body),
          directors: [directorBody(lana)],
        });
      });
    });

    it('при пропаже оригинала возвращает 500, сохраняет фильм и разрешает повтор с той же загрузкой', async () => {
      await withMovie(missingFile, async () => {
        const posterId = await upload();
        const path = await originalPath(posterId);
        await rm(path);
        await patch(missingFile.id)
          .send({ title: 'Подмена', posterId })
          .expect(500, internalError);
        await readMovie(missingFile.id).expect(200, missingFile);
        await writeFile(path, PNG_IMAGE, { flag: 'wx' });
        const retried = await patch(missingFile.id)
          .send({ posterId })
          .expect(200);
        await request(api.server)
          .get(poster(retried.body))
          .expect(200, PNG_IMAGE);
      });
    });

    it('при отказе на COMMIT откатывает поля и связи, убирает новую копию и сохраняет оба исходных файла', async () => {
      await withMovie(rollback, async () => {
        const saved = await patch(rollback.id)
          .send({ posterId: await upload() })
          .expect(200);
        const posterId = await upload();
        const before = await readdir('uploads/movies');
        await rejectDuplicateTitleAtCommit(async () => {
          await patch(rollback.id)
            .send({ title: fargo.title, directorIds: [lana.id], posterId })
            .expect(500, internalError);
        });
        expect(await readdir('uploads/movies')).toEqual(before);
        await readMovie(rollback.id).expect(200, saved.body);
        await request(api.server)
          .get(poster(saved.body))
          .expect(200, PNG_IMAGE);
        const retried = await patch(rollback.id).send({ posterId }).expect(200);
        await request(api.server)
          .get(poster(retried.body))
          .expect(200, PNG_IMAGE);
      });
    });

    it('не теряет изменения разных полей при параллельных PATCH', async () => {
      await withMovie(competingEdits, async () => {
        const { id } = competingEdits;
        const posterId = await upload();
        await Promise.all([
          patch(id).send({ genre: null, posterId }).expect(200),
          patch(id)
            .send({ title: 'Новое название', directorIds: [lana.id] })
            .expect(200),
        ]);
        const result = await readMovie(id).expect(200);
        await expectUpdated(result, competingEdits, {
          title: 'Новое название',
          genre: null,
          directors: [directorBody(lana)],
          poster: poster(result.body),
        });
        await request(api.server)
          .get(poster(result.body))
          .expect(200, PNG_IMAGE);
      });
    });

    it('при двух заменах постера оставляет на диске только привязанную копию', async () => {
      await withMovie(competingPosters, async () => {
        const { id } = competingPosters;
        const first = await upload();
        const second = await upload();
        const results = await Promise.all([
          patch(id).send({ posterId: first }).expect(200),
          patch(id).send({ posterId: second }).expect(200),
        ]);
        const urls = results.map((response) => poster(response.body));
        expect(new Set(urls).size).toBe(2);
        const current = poster((await readMovie(id).expect(200)).body);
        expect(urls).toContain(current);
        for (const url of urls) {
          if (url === current) {
            await request(api.server).get(url).expect(200, PNG_IMAGE);
          } else {
            await request(api.server).get(url).expect(404);
          }
        }
      });
    });
  });

  describe('DELETE /movies/:id', () => {
    const removable = editable('На удаление', { directors: pair });
    const competingDelete = editable('Одновременная замена и удаление');
    const legacy = editable('Прежний путь', {
      poster: '/uploads/legacy/outside.png',
    });
    const shared = editable('Общий файл');
    const other = editable('Вторая карточка с тем же файлом');

    it.each(deniedWrites)(
      'отклоняет удаление $reason с кодом $status и сохраняет фильм',
      async (access) => {
        const original = access.forDelete;
        await expectDenied(
          request(api.server).delete(`/movies/${original.id}`),
          access,
        );
        await readMovie(original.id).expect(200, original);
      },
    );

    it.each(missingMovies)('возвращает 404 для ID %s', async (id) => {
      await remove(id).expect(404, movieNotFound(id));
    });

    it('возвращает 204 без тела, удаляет постер и сохраняет режиссёров и другие связи', async () => {
      await withMovie(removable, async () => {
        const saved = await patch(removable.id)
          .send({ posterId: await upload() })
          .expect(200);
        const url = poster(saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        const result = await remove(removable.id).expect(204, '');
        expect(result.headers).not.toHaveProperty('content-type');
        await readMovie(removable.id).expect(404, movieNotFound(removable.id));
        await request(api.server).get(url).expect(404);
        await get(`/directors/${ethan.id}`).expect(200, directorBody(ethan));
        await get(`/directors/${lana.id}`).expect(200, directorBody(lana));
        await readMovie(noCountry.id).expect(200, noCountry);
      });
    });

    it('успешно удаляет фильм при невозможности очистить постер из другого каталога', async () => {
      await withMovie(legacy, async () => {
        await remove(legacy.id).expect(204, '');
        await readMovie(legacy.id).expect(404, movieNotFound(legacy.id));
      });
    });

    it('при одновременном PATCH и DELETE не восстанавливает фильм и не оставляет публичный файл', async () => {
      await withMovie(competingDelete, async () => {
        const { id } = competingDelete;
        const before = await readdir('uploads/movies');
        await patch(id)
          .send({ posterId: await upload() })
          .expect(200);
        const posterId = await upload();
        const path = await originalPath(posterId);
        const [updated] = await Promise.all([
          patch(id).send({ posterId }),
          remove(id).expect(204, ''),
        ]);
        if (updated.status === 404) {
          expect(updated.body).toEqual(movieNotFound(id));
          await access(path);
        } else {
          expect(updated.status).toBe(200);
          await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
        }
        await readMovie(id).expect(404, movieNotFound(id));
        expect(await readdir('uploads/movies')).toEqual(before);
      });
    });

    it('сохраняет прежний постер до удаления последней привязки', async () => {
      await withMovie(shared, async () => {
        const saved = await patch(shared.id)
          .send({ posterId: await upload() })
          .expect(200);
        const url = poster(saved.body);
        await withMovie(other, async () => {
          await api.db.getRepository(Movie).update(other.id, { poster: url });
          await remove(shared.id).expect(204, '');
          await readMovie(other.id).expect(200, { ...other, poster: url });
          await request(api.server).get(url).expect(200, PNG_IMAGE);
          await patch(other.id).send({ posterId: null }).expect(200);
          await request(api.server).get(url).expect(404);
        });
      });
    });

    it.each([
      {
        owner: 'активного',
        original: activeUse,
        entryId: activeEntry,
        actor: () => actors.user,
        rating: 0,
      },
      {
        owner: 'отключённого',
        original: inactiveUse,
        entryId: inactiveEntry,
        actor: () => inactive,
        rating: 100,
      },
    ])(
      'для списка $owner владельца возвращает 409 и сохраняет фильм, постер, связи и личную запись',
      async ({ original, entryId, actor, rating }) => {
        await withMovie(original, async () => {
          const saved = await patch(original.id)
            .send({ posterId: await upload() })
            .expect(200);
          const before = await get(`/user-movies/${entryId}`, 'admin').expect(
            200,
          );
          expect(before.body).toEqual({
            id: entryId,
            userId: actor().id,
            rating,
            watchedAt: now.toISOString(),
            comment: 'Просмотр',
            createdAt: timestamp,
            updatedAt: timestamp,
            movie: saved.body as MovieBody,
          });
          await remove(original.id).expect(409, inUse);
          await readMovie(original.id).expect(200, saved.body);
          await request(api.server)
            .get(poster(saved.body))
            .expect(200, PNG_IMAGE);
          await get(`/user-movies/${entryId}`, 'admin').expect(
            200,
            before.body,
          );
          if (actor() === actors.user) {
            const list = await get('/user-movies', 'user').expect(200);
            expect(list.body).toContainEqual(before.body);
          }
        });
      },
    );

    it.each([
      {
        when: 'при DELETE',
        deferred: false,
        original: editable('Неизвестный внешний ключ'),
      },
      {
        when: 'при COMMIT',
        deferred: true,
        original: editable('Отложенный внешний ключ'),
      },
    ])(
      'для другого внешнего ключа $when возвращает 500 и сохраняет постер и привязки',
      async ({ original, deferred }) => {
        await withMovie(original, async () => {
          const saved = await patch(original.id)
            .send({ posterId: await upload() })
            .expect(200);
          await api.db.query(`CREATE TABLE test_movie_reference (
          movie_id uuid REFERENCES "movie" ("id") ${deferred ? 'DEFERRABLE INITIALLY DEFERRED' : ''}
        )`);
          try {
            await api.db.query('INSERT INTO test_movie_reference VALUES ($1)', [
              original.id,
            ]);
            await remove(original.id).expect(500, internalError);
            await readMovie(original.id).expect(200, saved.body);
            await request(api.server)
              .get(poster(saved.body))
              .expect(200, PNG_IMAGE);
          } finally {
            await api.db.query('DROP TABLE test_movie_reference');
          }
        });
      },
    );
  });
});
