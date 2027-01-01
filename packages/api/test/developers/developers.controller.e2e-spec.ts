import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import { Developer } from '../../src/developers/entities/developer.entity';
import { MediaFile } from '../../src/files/entities/media-file.entity';
import { Game } from '../../src/games/entities/game.entity';
import { Publisher } from '../../src/publishers/entities/publisher.entity';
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

interface DeveloperBody {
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

function developer(
  fullName: string,
  fields: Partial<DeveloperBody> = {},
): DeveloperBody {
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
    message: `Разработчик с ID ${id} не найден`,
    violations: {},
  };
}

function validation(field: string, message: string) {
  return { status: 422, message, violations: { [field]: message } };
}

describe('DevelopersController (e2e)', () => {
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
    ...(['user', 'guest'] as const).map((role) => ({
      reason: `с ролью ${role}`,
      authorize: (test: request.Test) =>
        test.auth(actors[role].token, { type: 'bearer' }),
      error: { status: 403, message: 'Admin access required', violations: {} },
    })),
    {
      reason: 'после отзыва прав администратора при действующем токене',
      authorize: (test: request.Test) =>
        test.auth(demotedAdmin.token, { type: 'bearer' }),
      error: { status: 403, message: 'Admin access required', violations: {} },
    },
  ].map((row, index) => ({
    ...row,
    forUpdate: developer(`Protected edit ${index}`),
    forDelete: developer(`Protected delete ${index}`),
  }));
  const missingIds = [MISSING_ID, 'not-a-uuid'];

  const aster = developer('Aster Works');
  const beacon = developer('Beacon Works', {
    createdAt: '1990-01-01T00:00:00.000Z',
  });
  const shared = developer('Summit', {
    comment: 'Works упоминается только в комментарии',
  });
  const partner = developer('Kite');
  const publisher = {
    id: randomUUID(),
    fullName: 'Indigo Publishing',
    photo: null,
    comment: null,
    createdAt: '2019-01-01T00:00:00.000Z',
    updatedAt: '2019-02-01T00:00:00.000Z',
  };
  const observatory = {
    id: randomUUID(),
    title: 'The Observatory',
    completionDate: '2024-06-20',
    playTimeHours: 7.5,
    comment: 'Пройдена',
    rating: 85,
    cover: '/uploads/games/observatory.png',
    createdAt: '2024-01-01T03:04:05.000Z',
    updatedAt: '2024-07-01T06:07:08.000Z',
  };
  const expedition = {
    id: '00000000-0000-4000-8000-000000000002',
    title: 'Expedition',
    completionDate: null,
    playTimeHours: 0,
    comment: null,
    rating: 0,
    cover: null,
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2022-01-01T00:00:00.000Z',
  };
  const prologue = {
    ...expedition,
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Prologue',
    playTimeHours: null,
    rating: null,
  };
  const studios = Array.from({ length: 11 }, (_, i) =>
    developer(`Violet Studio ${String(i + 1).padStart(2, '0')}`),
  );
  const removable = developer('Zenith');
  const editable = developer('North', {
    comment: 'Прежний комментарий',
    createdAt: '2022-01-01T00:00:00.000Z',
    updatedAt: '2022-01-01T00:00:00.000Z',
  });
  const clearComment = developer('South', { comment: 'Убрать' });
  const keepComment = developer('Pixel', { comment: 'Сохранить' });
  const photoEdit = developer('Meadow');
  const failedPhotoEdit = developer('Mirage');
  const missingOriginalEdit = developer('Remedy');
  const rolledBackEdit = developer('Tundra');
  const legacyPhotoEdit = developer('Dawn', {
    photo: '/uploads/legacy/dawn.png',
  });
  const photoDelete = developer('Daybreak');
  const rolledBackDelete = developer('Lighthouse');
  const legacyPhotoDelete = developer('Horizon', {
    photo: '/uploads/legacy/horizon.png',
  });
  const multipartEdit = developer('Orbit');
  const legacyEdit = developer('Marble');
  const deniedEdit = developer('Flame');
  const arrayEdit = developer('Forest');
  const concurrentEdit = developer('Oasis');
  const emptyEdit = developer('Cascade');
  const repeatedEdit = developer('Pool', { comment: 'Без изменений' });
  const alreadyCleared = developer('Crater');

  const invalidFields = [
    {
      reason: 'число вместо названия',
      fields: { fullName: 25 },
      error: validation('fullName', 'fullName must be a string'),
    },
    {
      reason: 'массив вместо комментария',
      fields: { comment: [] },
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
      reason: 'запись связи с игрой через games',
      fields: { games: [{ id: observatory.id }] },
      error: validation('games', 'property games should not exist'),
    },
    {
      reason: 'путь к логотипу в JSON',
      fields: { photo: '/uploads/developers/other.png' },
      error: validation('photo', 'property photo should not exist'),
    },
    {
      reason: 'URL вместо ID логотипа',
      fields: { photoId: 'https://example.com/image.jpg' },
      error: validation('photoId', 'photoId must be a UUID'),
    },
    {
      reason: 'старый флаг удаления логотипа',
      fields: { removePhoto: true },
      error: validation('removePhoto', 'property removePhoto should not exist'),
    },
  ];
  const invalidUpdates = [
    ...invalidFields,
    {
      reason: 'null вместо названия',
      fields: { fullName: null },
      error: validation('fullName', 'fullName must be a string'),
    },
    ...['', '   '].map((fullName) => ({
      reason: `название ${JSON.stringify(fullName)}`,
      fields: { fullName },
      error: validation(
        'fullName',
        'Название разработчика не может быть пустым',
      ),
    })),
  ].map((row, index) => ({
    ...row,
    original: developer(`Validation ${index}`, { comment: 'Исходный' }),
  }));
  const sharedPhotos = ['замена', 'снятие', 'удаление карточки'].map(
    (operation, index) => {
      const photo = `/uploads/developers/${randomUUID()}.png`;
      return {
        operation,
        photo,
        first: developer(`Legacy ${index} A`, { photo }),
        second: developer(`Legacy ${index} B`, { photo }),
      };
    },
  );
  const catalog = [
    ...sharedPhotos.flatMap(({ first, second }) => [first, second]),
    shared,
    partner,
    beacon,
    aster,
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
    ...studios.toReversed(),
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
  ];

  async function saveDevelopers(...items: DeveloperBody[]) {
    await api.db.getRepository(Developer).upsert(
      items.map((item) => ({
        ...item,
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      })),
      ['id'],
    );
  }

  async function saveSharedGame() {
    await api.db.getRepository(Game).save({
      ...observatory,
      completionDate: new Date(observatory.completionDate),
      createdAt: new Date(observatory.createdAt),
      updatedAt: new Date(observatory.updatedAt),
      developers: [{ id: shared.id }, { id: partner.id }],
      publishers: [{ id: publisher.id }],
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
    demotedAdmin = await createActor(api, {
      username: 'demoted_admin',
      role: UserRole.ADMIN,
    });
    await api.db
      .getRepository(User)
      .update(demotedAdmin.id, { role: UserRole.USER });
    await saveDevelopers(...catalog);
    await api.db.getRepository(Publisher).save({
      ...publisher,
      createdAt: new Date(publisher.createdAt),
      updatedAt: new Date(publisher.updatedAt),
    });
    await saveSharedGame();
    await api.db.getRepository(Game).save(
      [expedition, prologue].map((game) => ({
        ...game,
        createdAt: new Date(game.createdAt),
        updatedAt: new Date(game.updatedAt),
        developers: [{ id: keepComment.id }, { id: beacon.id }],
      })),
    );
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

  function readDeveloper(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/developers/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  async function uploadPhoto(
    actor = actors.admin,
    bytes: Buffer = PNG_IMAGE,
    filename = 'logo.png',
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
    const { photo } = body as DeveloperBody;
    if (!photo) throw new Error('В ответе нет логотипа');
    expect(photo).toMatch(/^\/uploads\/developers\/[a-f0-9-]{36}\.png$/);
    return photo;
  }

  function editDeveloper(id: string) {
    return request(api.server)
      .patch(`/developers/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function rejectDuplicateNameAtCommit(write: () => Promise<void>) {
    // PostgreSQL проверяет уникальность названия только на COMMIT.
    await api.db
      .query(`ALTER TABLE "developer" ADD CONSTRAINT test_reject_developer_write
        UNIQUE ("fullName") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await write();
    } finally {
      await api.db.query(
        'ALTER TABLE "developer" DROP CONSTRAINT test_reject_developer_write',
      );
    }
  }

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  describe('OpenAPI разработчиков', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const listItemRef = { $ref: '#/components/schemas/DeveloperListItemDto' };
    const developerRef = { $ref: '#/components/schemas/DeveloperDto' };
    const statsRef = { $ref: '#/components/schemas/DeveloperStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает поиск, сортировку и лимит на единственном маршруте списка', () => {
      expect(document.paths['/developers/search']).toBeUndefined();
      expect(document.paths['/developers']?.get?.parameters).toMatchObject([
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
      { method: 'post', path: '/developers', dto: 'CreateDeveloperDto' },
      { method: 'patch', path: '/developers/{id}', dto: 'UpdateDeveloperDto' },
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
        expect(schema).not.toHaveProperty('properties.games');
      },
    );

    it.each([
      {
        method: 'get',
        path: '/developers',
        status: 200,
        schema: { type: 'array', items: listItemRef },
        errors: [403, 422],
      },
      {
        method: 'get',
        path: '/developers/stats',
        status: 200,
        schema: statsRef,
        errors: [403],
      },
      {
        method: 'get',
        path: '/developers/{id}',
        status: 200,
        schema: developerRef,
        errors: [403, 404],
      },
      {
        method: 'post',
        path: '/developers',
        status: 201,
        schema: developerRef,
        errors: [400, 403, 415, 422],
      },
      {
        method: 'patch',
        path: '/developers/{id}',
        status: 200,
        schema: developerRef,
        errors: [400, 403, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/developers/{id}',
        status: 204,
        schema: null,
        errors: [403, 404],
      },
    ] as const)(
      'описывает Bearer, статус $status и схемы ответов $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path === '/developers/{id}') {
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

    it.each(['DeveloperListItemDto', 'DeveloperDto'])(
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
        expect(schema).not.toHaveProperty('properties.photoId');
      },
    );

    it('требует массив DeveloperGameDto только в карточке разработчика', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.DeveloperListItemDto).not.toHaveProperty(
        'properties.games',
      );
      expect(schemas?.DeveloperDto).toHaveProperty(
        'required',
        expect.arrayContaining(['games']),
      );
      expect(schemas?.DeveloperDto).toMatchObject({
        properties: {
          games: {
            type: 'array',
            items: { $ref: '#/components/schemas/DeveloperGameDto' },
          },
        },
      });
    });

    it('описывает разработчика в игре отдельной схемой без обратных ссылок', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.Game).toHaveProperty('properties.developers.items', {
        $ref: '#/components/schemas/GameDeveloperDto',
      });
      const schema = schemas?.GameDeveloperDto;
      const properties = {
        id: { type: 'string', format: 'uuid' },
        fullName: { type: 'string' },
        photo: { type: 'string', nullable: true },
        comment: { type: 'string', nullable: true },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
      };
      expect(schema).toHaveProperty(
        'required',
        expect.arrayContaining(Object.keys(properties)),
      );
      expect(schema).toMatchObject({ properties });
      expect(schema).not.toHaveProperty('properties.games');
      expect(schema).not.toHaveProperty('properties.photoId');
    });

    it('описывает календарную дату, числа и обязательные поля вложенной игры без обратных ссылок', () => {
      const schema = document.components?.schemas?.DeveloperGameDto;
      const properties = {
        id: { type: 'string', format: 'uuid' },
        title: { type: 'string' },
        completionDate: { type: 'string', format: 'date', nullable: true },
        playTimeHours: { type: 'number', nullable: true },
        comment: { type: 'string', nullable: true },
        rating: { type: 'integer', nullable: true },
        cover: { type: 'string', nullable: true },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
      };
      expect(schema).toHaveProperty(
        'required',
        expect.arrayContaining(Object.keys(properties)),
      );
      expect(schema).toMatchObject({ properties });
      expect(schema).not.toHaveProperty('properties.developers');
      expect(schema).not.toHaveProperty('properties.publishers');
    });

    it('описывает total как обязательное неотрицательное целое', () => {
      expect(document.components?.schemas?.DeveloperStatsDto).toMatchObject({
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      });
    });

    it('исключает PUT из контракта', () => {
      expect(document.paths['/developers/{id}']?.put).toBeUndefined();
    });
  });

  describe('GET /developers', () => {
    checkReadAccess('/developers');

    it.each(readers)(
      'возвращает весь справочник без игр для роли %s',
      async (role) => {
        const response = await request(api.server)
          .get('/developers')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200);
        expectCatalog(response.body);
      },
    );

    it.each([
      {
        order: 'по названию по умолчанию',
        query: { limit: 1 },
        expected: [aster],
      },
      {
        order: 'по названию по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        expected: [aster, beacon],
      },
      {
        order: 'по названию по убыванию',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        expected: [removable, ...studios.slice(-1)],
      },
      {
        order: 'от самого раннего',
        query: { sortBy: 'createdAt', sortOrder: 'ASC', limit: 1 },
        expected: [beacon],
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
          .get('/developers')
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
        query: { sortBy: ['fullName', 'createdAt'] },
        error: validation(
          'sortBy',
          'sortBy must be one of the following values: fullName, createdAt',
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
        query: { sortOrder: ['ASC', 'DESC'] },
        error: validation(
          'sortOrder',
          'sortOrder must be one of the following values: ASC, DESC',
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
        query: { q: 'Violet' },
        error: validation('q', 'property q should not exist'),
      },
      {
        query: { search: ['Aster', 'Beacon'] },
        error: validation('search', 'search must be a string'),
      },
      {
        query: { search: '   ' },
        error: validation('search', 'Строка поиска не может быть пустой'),
      },
    ])('отклоняет недопустимые параметры $query', async ({ query, error }) => {
      await request(api.server)
        .get('/developers')
        .auth(actors.user.token, { type: 'bearer' })
        .query(query)
        .expect(422, error);
    });

    it('возвращает ошибки всех неверных параметров', async () => {
      await request(api.server)
        .get('/developers')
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

  describe('GET /developers/stats', () => {
    checkReadAccess('/developers/stats');

    it.each(readers)(
      'возвращает точное число разработчиков для роли %s',
      async (role) => {
        await request(api.server)
          .get('/developers/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: catalog.length });
      },
    );
  });

  describe('GET /developers с поиском по названию', () => {
    checkReadAccess('/developers?search=Works');

    it.each(readers)(
      'для роли %s ищет подстроку без учёта регистра только в названии',
      async (role) => {
        await request(api.server)
          .get('/developers')
          .auth(actors[role].token, { type: 'bearer' })
          .query({ search: 'oRk' })
          .expect(200, [aster, beacon]);
      },
    );

    it('без limit возвращает все совпадения по алфавиту, в том числе после десятого', async () => {
      await request(api.server)
        .get('/developers')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Violet' })
        .expect(200, studios);
    });

    it('применяет сортировку и лимит к отфильтрованным разработчикам', async () => {
      await request(api.server)
        .get('/developers')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Violet', sortOrder: 'DESC', limit: 2 })
        .expect(200, studios.toReversed().slice(0, 2));
    });

    it('при одинаковой дате создания упорядочивает совпадения по ID', async () => {
      const byId = studios.toSorted((a, b) => a.id.localeCompare(b.id));
      await request(api.server)
        .get('/developers')
        .auth(actors.guest.token, { type: 'bearer' })
        .query({ search: 'Violet', sortBy: 'createdAt' })
        .expect(200, byId);
    });

    it.each(['Нет такого разработчика', '%', '_'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await request(api.server)
          .get('/developers')
          .auth(actors.guest.token, { type: 'bearer' })
          .query({ search })
          .expect(200, []);
      },
    );

    it('не обслуживает старый адрес поиска', async () => {
      await request(api.server)
        .get('/developers/search?q=Violet')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404);
    });
  });

  describe('GET /developers/:id', () => {
    checkReadAccess(`/developers/${shared.id}`);

    it.each(readers)(
      'для роли %s возвращает только игры разработчика без обратных ссылок',
      async (role) => {
        await readDeveloper(shared.id, role).expect(200, {
          ...shared,
          games: [observatory],
        });
      },
    );

    it('возвращает игры по ID и различает нули и null в их полях', async () => {
      await readDeveloper(beacon.id).expect(200, {
        ...beacon,
        games: [prologue, expedition],
      });
    });

    it('возвращает пустой массив игр для разработчика без связей', async () => {
      await readDeveloper(aster.id).expect(200, { ...aster, games: [] });
    });

    it.each(readers.flatMap((role) => missingIds.map((id) => ({ role, id }))))(
      'для роли $role сообщает об отсутствии разработчика с ID $id',
      async ({ role, id }) => {
        await readDeveloper(id, role).expect(404, notFound(id));
      },
    );
  });

  describe('POST /developers', () => {
    const fullName = 'Larian Studios';
    const comment = 'Бельгия';

    function createWithPhoto(photoId: string, name = fullName) {
      return request(api.server)
        .post('/developers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: name, photoId });
    }

    afterEach(async () => {
      const developers = api.db.getRepository(Developer);
      const created = await developers.findBy({ fullName });
      await developers.delete({ fullName });
      for (const { photo } of created) {
        if (photo?.startsWith('/uploads/developers/')) {
          await rm(photo.slice(1), { force: true });
        }
      }
    });

    it.each(rejectedWrites)(
      'не создаёт разработчика $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/developers'))
          .send({ fullName })
          .expect(error.status, error);
        await request(api.server)
          .get('/developers')
          .auth(actors.admin.token, { type: 'bearer' })
          .query({ search: fullName })
          .expect(200, []);
      },
    );

    it('проверяет права гостя до валидации пустого тела', async () => {
      await request(api.server)
        .post('/developers')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it.each([
      {
        scenario: 'с комментарием',
        fields: { fullName, comment },
        expectedComment: comment,
      },
      {
        scenario: 'только с названием',
        fields: { fullName },
        expectedComment: null,
      },
      {
        scenario: 'с null для комментария и логотипа',
        fields: { fullName, comment: null, photoId: null },
        expectedComment: null,
      },
    ])(
      'создаёт разработчика $scenario',
      async ({ fields, expectedComment }) => {
        const response = await request(api.server)
          .post('/developers')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(fields)
          .expect(201);
        const created = response.body as DeveloperBody;
        expect(created).toEqual({
          id: uuid,
          fullName,
          comment: expectedComment,
          photo: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          games: [],
        });
        await readDeveloper(created.id).expect(200, created);
      },
    );

    it.each([
      { role: 'user', status: 403, message: 'Admin access required' },
      { role: 'admin', status: 415, message: 'Ожидается application/json' },
    ] as const)(
      'отклоняет multipart от $role со статусом $status',
      async ({ role, status, message }) => {
        await request(api.server)
          .post('/developers')
          .auth(actors[role].token, { type: 'bearer' })
          .field('fullName', fullName)
          .attach('photo', PNG_IMAGE, 'logo.png')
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
        const { photo } = response.body as DeveloperBody;
        if (!photo) throw new Error('В ответе нет логотипа');
        expect(photo).toMatch(/^\/uploads\/developers\/[a-f0-9-]{36}\.[a-z]+$/);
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
      const created = response.body as DeveloperBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        photo: publicPhoto(created),
        comment: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        games: [],
      });
      await readDeveloper(created.id).expect(200, created);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      await request(api.server)
        .get(publicPhoto(created))
        .expect(200, PNG_IMAGE);
    });

    it('после отката создания позволяет повторить запрос с той же загрузкой', async () => {
      const photoId = await uploadPhoto();

      await rejectDuplicateNameAtCommit(async () => {
        await createWithPhoto(photoId, shared.fullName).expect(500, {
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

    it('при одновременном создании двух разработчиков привязывает загрузку ровно один раз', async () => {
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
        validation('photoId', 'Логотип недоступен'),
      );
      await expect(access(original)).rejects.toMatchObject({ code: 'ENOENT' });
      await createWithPhoto(photoId).expect(
        422,
        validation('photoId', 'Логотип недоступен'),
      );
      const list = await request(api.server)
        .get('/developers')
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
      'одинаково отклоняет %s ID логотипа',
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
          validation('photoId', 'Логотип недоступен'),
        );
      },
    );

    it.each(invalidFields)('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/developers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, ...fields })
        .expect(422, error);
    });

    it('возвращает нарушения обоих полей с первой ошибкой в message', async () => {
      await request(api.server)
        .post('/developers')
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
      'требует строковое название для тела %j',
      async (body) => {
        await request(api.server)
          .post('/developers')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(body)
          .expect(422, validation('fullName', 'fullName must be a string'));
      },
    );

    it.each(['', '   '])('отклоняет пустое название %j', async (value) => {
      await request(api.server)
        .post('/developers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: value })
        .expect(
          422,
          validation('fullName', 'Название разработчика не может быть пустым'),
        );
    });
  });

  describe('PATCH /developers/:id', () => {
    it('не изменяет разработчика через прежний PUT', async () => {
      await request(api.server)
        .put(`/developers/${legacyEdit.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: 'Подмена' })
        .expect(404);
      await readDeveloper(legacyEdit.id).expect(200, {
        ...legacyEdit,
        games: [],
      });
    });

    it('проверяет право записи до валидации полей', async () => {
      await request(api.server)
        .patch(`/developers/${deniedEdit.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ fullName: null })
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
      await readDeveloper(deniedEdit.id).expect(200, {
        ...deniedEdit,
        games: [],
      });
    });

    it('отклоняет массив вместо объекта без изменения карточки', async () => {
      await editDeveloper(arrayEdit.id).send([]).expect(422);
      await readDeveloper(arrayEdit.id).expect(200, {
        ...arrayEdit,
        games: [],
      });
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
          const response = await editDeveloper(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({
            ...original,
            updatedAt: timestamp,
            games: [],
          });
          const { updatedAt } = response.body as DeveloperBody;
          expect(Date.parse(updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readDeveloper(original.id).expect(200, response.body);
        } finally {
          await saveDevelopers(original);
        }
      },
    );

    it('сохраняет оба изменения при одновременных PATCH разных полей', async () => {
      const { id } = concurrentEdit;
      const fullName = 'Oasis Studio';
      const comment = 'Новый комментарий';
      try {
        const responses = await Promise.all([
          editDeveloper(id).send({ fullName }).expect(200),
          editDeveloper(id).send({ comment }).expect(200),
        ]);
        const times = responses.map(
          ({ body }) => (body as DeveloperBody).updatedAt,
        );
        expect(new Set(times).size).toBe(2);
        await readDeveloper(id).expect(200, {
          ...concurrentEdit,
          fullName,
          comment,
          updatedAt: times.toSorted().at(-1),
          games: [],
        });
      } finally {
        await saveDevelopers(concurrentEdit);
      }
    });

    it.each(rejectedWrites)(
      'не изменяет разработчика $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(
          request(api.server).patch(`/developers/${forUpdate.id}`),
        )
          .send({ fullName: 'Подмена' })
          .expect(error.status, error);
        await readDeveloper(forUpdate.id).expect(200, {
          ...forUpdate,
          games: [],
        });
      },
    );

    it.each([
      {
        result: 'меняет название и комментарий',
        original: editable,
        fields: { fullName: 'North Star', comment: 'Новый комментарий' },
        games: [],
      },
      {
        result:
          'сохраняет пропущенный комментарий и возвращает игры по возрастанию ID',
        original: keepComment,
        fields: { fullName: 'Pixel Lab' },
        games: [prologue, expedition],
      },
      {
        result: 'очищает комментарий по null и сохраняет название',
        original: clearComment,
        fields: { comment: null },
        games: [],
      },
    ])(
      'по запросу администратора $result',
      async ({ original, fields, games }) => {
        try {
          const response = await editDeveloper(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({
            ...original,
            ...fields,
            games,
            updatedAt: timestamp,
          });
          const { updatedAt } = response.body as DeveloperBody;
          expect(Date.parse(updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readDeveloper(original.id).expect(200, response.body);
        } finally {
          await saveDevelopers(original);
        }
      },
    );

    it('отказывает гостю до проверки формата запроса и поиска разработчика', async () => {
      await request(api.server)
        .patch(`/developers/${MISSING_ID}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('отклоняет multipart без изменения разработчика', async () => {
      await editDeveloper(multipartEdit.id)
        .field('fullName', 'Подмена')
        .expect(415, {
          status: 415,
          message: 'Ожидается application/json',
          violations: {},
        });
      await readDeveloper(multipartEdit.id).expect(200, {
        ...multipartEdit,
        games: [],
      });
    });

    it('сохраняет логотип при пропуске, меняет его по ID и снимает по null', async () => {
      const { id } = photoEdit;
      const first = await uploadPhoto();
      const second = await uploadPhoto();
      const firstPath = await photoPath(first);
      const secondPath = await photoPath(second);
      try {
        const initial = await editDeveloper(id)
          .send({ photoId: first })
          .expect(200);
        const firstUrl = publicPhoto(initial.body);
        const kept = await editDeveloper(id)
          .send({ comment: 'Новый комментарий' })
          .expect(200);
        expect(kept.body).toHaveProperty('photo', firstUrl);
        await request(api.server).get(firstUrl).expect(200, PNG_IMAGE);
        const changed = await editDeveloper(id)
          .send({ photoId: second })
          .expect(200);
        const secondUrl = publicPhoto(changed.body);
        expect(secondUrl).not.toBe(firstUrl);
        await request(api.server).get(firstUrl).expect(404);
        await expect(access(firstPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await request(api.server).get(secondUrl).expect(200, PNG_IMAGE);
        const cleared = await editDeveloper(id)
          .send({ photoId: null })
          .expect(200);
        expect(cleared.body).toHaveProperty('photo', null);
        await readDeveloper(id).expect(200, cleared.body);
        await request(api.server)
          .get(secondUrl)
          .set('If-None-Match', '*')
          .expect(404);
        await expect(access(secondPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
      } finally {
        await saveDevelopers(photoEdit);
      }
    });

    it('снимает привязку, даже если прежний логотип нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoEdit;
      try {
        const updated = await editDeveloper(id)
          .send({ photoId: null })
          .expect(200);
        expect(updated.body).toHaveProperty('photo', null);
        await readDeveloper(id).expect(200, updated.body);
      } finally {
        await saveDevelopers(legacyPhotoEdit);
      }
    });

    it('при недоступной загрузке не изменяет название или прежний логотип', async () => {
      const { id } = failedPhotoEdit;
      const photoId = await uploadPhoto();
      try {
        const saved = await editDeveloper(id).send({ photoId }).expect(200);
        await editDeveloper(id)
          .send({ fullName: 'Подмена', photoId: MISSING_ID })
          .expect(422, validation('photoId', 'Логотип недоступен'));
        await readDeveloper(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDeveloper(id).send({ photoId: null });
        await saveDevelopers(failedPhotoEdit);
      }
    });

    it('при пропаже оригинала возвращает 500 и позволяет повторить PATCH с тем же photoId', async () => {
      const { id } = missingOriginalEdit;
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      await rm(path);
      try {
        await editDeveloper(id)
          .send({ photoId, comment: 'Подмена' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readDeveloper(id).expect(200, {
          ...missingOriginalEdit,
          games: [],
        });

        await writeFile(path, PNG_IMAGE, { flag: 'wx' });
        const retried = await editDeveloper(id).send({ photoId }).expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDeveloper(id).send({ photoId: null });
        await saveDevelopers(missingOriginalEdit);
      }
    });

    it('при отказе БД сохраняет прежний логотип и позволяет повторить замену с тем же ID', async () => {
      const { id } = rolledBackEdit;
      const previous = await uploadPhoto();
      const next = await uploadPhoto();
      const saved = await editDeveloper(id)
        .send({ photoId: previous })
        .expect(200);
      const before = new Set(await readdir('uploads/developers'));
      try {
        await rejectDuplicateNameAtCommit(async () => {
          await editDeveloper(id)
            .send({ fullName: shared.fullName, photoId: next })
            .expect(500, {
              status: 500,
              message: 'Internal server error',
              violations: {},
            });
        });
        await readDeveloper(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
        expect(new Set(await readdir('uploads/developers'))).toEqual(before);
        await request(api.server).get(`/files/${next}`).expect(404);
        const retried = await editDeveloper(id)
          .send({ photoId: next })
          .expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editDeveloper(id).send({ photoId: null });
        await saveDevelopers(rolledBackEdit);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await editDeveloper(original.id)
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await readDeveloper(original.id).expect(200, {
          ...original,
          games: [],
        });
      },
    );

    it.each(missingIds)(
      'сообщает об отсутствии разработчика с ID %s',
      async (id) => {
        await editDeveloper(id)
          .send({ fullName: 'Новое название' })
          .expect(404, notFound(id));
      },
    );

    it('проверяет существование разработчика до получения временного файла', async () => {
      await editDeveloper(MISSING_ID)
        .send({ photoId: MISSING_ID })
        .expect(404, notFound(MISSING_ID));
    });
  });

  it.each(sharedPhotos)(
    'сохраняет общий файл до снятия последней привязки ($operation)',
    async ({ operation, photo, first, second }) => {
      await mkdir('uploads/developers', { recursive: true });
      await writeFile(photo.slice(1), PNG_IMAGE);
      try {
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        if (operation === 'удаление карточки') {
          await request(api.server)
            .delete(`/developers/${first.id}`)
            .auth(actors.admin.token, { type: 'bearer' })
            .expect(204);
        } else {
          const photoId = operation === 'замена' ? await uploadPhoto() : null;
          await editDeveloper(first.id).send({ photoId }).expect(200);
        }

        const remaining = await readDeveloper(second.id).expect(200);
        expect(remaining.body).toHaveProperty('photo', photo);
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        await editDeveloper(second.id).send({ photoId: null }).expect(200);
        await request(api.server).get(photo).expect(404);
      } finally {
        if (operation === 'замена') {
          await editDeveloper(first.id).send({ photoId: null });
        }
        await saveDevelopers(first, second);
        await rm(photo.slice(1), { force: true });
      }
    },
  );

  describe('DELETE /developers/:id', () => {
    it('при отказе БД на COMMIT сохраняет разработчика и его логотип', async () => {
      const { id } = rolledBackDelete;
      const photoId = await uploadPhoto();
      // Отложенный внешний ключ позволяет выполнить DELETE, но отклоняет COMMIT.
      await api.db.query(`CREATE TABLE test_developer_reference (
        developer_id uuid REFERENCES "developer" ("id") DEFERRABLE INITIALLY DEFERRED
      )`);
      try {
        await api.db.query('INSERT INTO test_developer_reference VALUES ($1)', [
          id,
        ]);
        const saved = await editDeveloper(id).send({ photoId }).expect(200);
        const url = publicPhoto(saved.body);

        await request(api.server)
          .delete(`/developers/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readDeveloper(id).expect(200, saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
      } finally {
        await api.db.query('DROP TABLE test_developer_reference');
        await editDeveloper(id).send({ photoId: null });
        await saveDevelopers(rolledBackDelete);
      }
    });

    it('удаляет разработчика, даже если его логотип нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoDelete;
      try {
        await request(api.server)
          .delete(`/developers/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readDeveloper(id).expect(404, notFound(id));
      } finally {
        await saveDevelopers(legacyPhotoDelete);
      }
    });

    it('закрывает публичный доступ к логотипу после удаления разработчика', async () => {
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      try {
        const saved = await editDeveloper(photoDelete.id)
          .send({ photoId })
          .expect(200);
        const url = publicPhoto(saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await request(api.server)
          .delete(`/developers/${photoDelete.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await request(api.server).get(url).expect(404);
        await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      } finally {
        await saveDevelopers(photoDelete);
      }
    });

    it.each(rejectedWrites)(
      'не удаляет разработчика $reason',
      async ({ authorize, error, forDelete }) => {
        await authorize(
          request(api.server).delete(`/developers/${forDelete.id}`),
        ).expect(error.status, error);
        await readDeveloper(forDelete.id).expect(200, {
          ...forDelete,
          games: [],
        });
      },
    );

    it('удаляет разработчика по запросу администратора и возвращает пустое тело', async () => {
      try {
        const response = await request(api.server)
          .delete(`/developers/${removable.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        expect(response.headers).not.toHaveProperty('content-type');
        await readDeveloper(removable.id).expect(404, notFound(removable.id));
      } finally {
        await saveDevelopers(removable);
      }
    });

    it('при удалении разработчика сохраняет игру, другого разработчика и издателя', async () => {
      const readGame = () =>
        request(api.server)
          .get(`/games/${observatory.id}`)
          .auth(actors.user.token, { type: 'bearer' });
      const before = await readGame().expect(200);
      expect(before.body).toHaveProperty(
        'developers',
        expect.arrayContaining([shared, partner]),
      );
      expect(before.body).toHaveProperty('publishers', [publisher]);
      try {
        await request(api.server)
          .delete(`/developers/${partner.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(204, '');
        await readDeveloper(partner.id).expect(404, notFound(partner.id));
        await readGame().expect(200, {
          ...observatory,
          developers: [shared],
          publishers: [publisher],
        });
        await readDeveloper(shared.id).expect(200, {
          ...shared,
          games: [observatory],
        });
      } finally {
        await saveDevelopers(partner);
        await saveSharedGame();
      }
    });

    it.each(missingIds)(
      'сообщает об отсутствии разработчика с ID %s',
      async (id) => {
        await request(api.server)
          .delete(`/developers/${id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(404, notFound(id));
      },
    );
  });
});
