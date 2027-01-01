import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import { Developer } from '../../src/developers/entities/developer.entity';
import { Game } from '../../src/games/entities/game.entity';
import { MediaFile } from '../../src/files/entities/media-file.entity';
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

interface PublisherBody {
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

function publisher(
  fullName: string,
  fields: Partial<PublisherBody> = {},
): PublisherBody {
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
    message: `Издатель с ID ${id} не найден`,
    violations: {},
  };
}

function validation(field: string, message: string) {
  return { status: 422, message, violations: { [field]: message } };
}

describe('PublishersController (e2e)', () => {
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
    forUpdate: publisher(`Protected edit ${index}`),
    forDelete: publisher(`Protected delete ${index}`),
  }));
  const missingIds = [MISSING_ID, 'not-a-uuid'];

  const aurora = publisher('Aurora', { comment: 'Партнёр CD Projekt' });
  const cdProjekt = publisher('CD Projekt', {
    comment: 'Варшава',
    createdAt: '1990-01-01T00:00:00.000Z',
  });
  const projektBlue = publisher('Projekt Blue');
  const indie = Array.from({ length: 11 }, (_, i) =>
    publisher(`Indie ${String(i + 1).padStart(2, '0')}`),
  );
  const removable = publisher('Zenith');
  const editable = publisher('Valve', {
    comment: 'Прежний комментарий',
    createdAt: '2022-01-01T00:00:00.000Z',
    updatedAt: '2022-01-01T00:00:00.000Z',
  });
  const clearComment = publisher('Eidos', { comment: 'Убрать' });
  const keepComment = publisher('Frost', { comment: 'Сохранить' });
  const photoEdit = publisher('Mint');
  const failedPhotoEdit = publisher('North');
  const missingOriginalEdit = publisher('South');
  const rolledBackEdit = publisher('Pacific');
  const legacyPhotoEdit = publisher('Retro', {
    photo: '/uploads/legacy/retro.png',
  });
  const photoDelete = publisher('Orbit');
  const rolledBackDelete = publisher('Ocean');
  const legacyPhotoDelete = publisher('Old Town', {
    photo: '/uploads/legacy/old-town.png',
  });
  const multipartEdit = publisher('Field');
  const legacyEdit = publisher('Forest');
  const deniedEdit = publisher('Meadow');
  const arrayEdit = publisher('Cliff');
  const emptyEdit = publisher('Grove');
  const repeatedEdit = publisher('Shore', { comment: 'Без изменений' });
  const alreadyCleared = publisher('Sky');
  const concurrentEdit = publisher('Cloud');
  const toDelete = publisher('Summit');
  const coPublisher = publisher('Lake');

  const witcher = {
    id: randomUUID(),
    title: 'The Witcher',
    completionDate: '2024-02-29',
    playTimeHours: 42.5,
    comment: 'Пройдено',
    rating: 0,
    cover: '/uploads/games/witcher.png',
    createdAt: '2024-02-29T20:30:45.123Z',
    updatedAt: '2024-03-01T00:01:02.345Z',
  };
  const dawn = {
    id: randomUUID(),
    title: 'Dawn',
    completionDate: null,
    playTimeHours: null,
    comment: null,
    rating: null,
    cover: null,
    createdAt: '2024-03-01T10:00:00.000Z',
    updatedAt: '2024-03-01T11:00:00.000Z',
  };
  const sharedGame = {
    ...dawn,
    id: randomUUID(),
    title: 'Oceans',
    playTimeHours: 0,
  };
  const studio = publisher('Studio', { comment: 'Разработчик' });
  const linkedGames = [witcher, dawn].sort((a, b) => a.id.localeCompare(b.id));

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
      reason: 'попытку изменить связи с играми',
      fields: { games: [] },
      error: validation('games', 'property games should not exist'),
    },
    {
      reason: 'запись служебного поля updatedAt',
      fields: { updatedAt: '2024-01-01T00:00:00.000Z' },
      error: validation('updatedAt', 'property updatedAt should not exist'),
    },
    {
      reason: 'путь к логотипу в JSON',
      fields: { photo: '/uploads/publishers/other.png' },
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
    {
      reason: 'null вместо названия',
      fields: { fullName: null },
      error: validation('fullName', 'fullName must be a string'),
    },
    ...['', '   '].map((fullName) => ({
      reason: `название ${JSON.stringify(fullName)}`,
      fields: { fullName },
      error: validation('fullName', 'Название издателя не может быть пустым'),
    })),
  ];
  const invalidUpdates = invalidFields.map((row, index) => ({
    ...row,
    original: publisher(`Invalid edit ${index}`, { comment: 'Исходный' }),
  }));
  const sharedPhotos = ['замена', 'снятие', 'удаление карточки'].map(
    (operation, index) => {
      const photo = `/uploads/publishers/${randomUUID()}.png`;
      return {
        operation,
        photo,
        first: publisher(`Legacy ${index} A`, { photo }),
        second: publisher(`Legacy ${index} B`, { photo }),
      };
    },
  );
  const catalog = [
    ...sharedPhotos.flatMap(({ first, second }) => [first, second]),
    aurora,
    cdProjekt,
    projektBlue,
    ...indie.toReversed(),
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
    concurrentEdit,
    toDelete,
    coPublisher,
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
  ];

  async function savePublishers(...items: PublisherBody[]) {
    await api.db.getRepository(Publisher).upsert(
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
      ...sharedGame,
      createdAt: new Date(sharedGame.createdAt),
      updatedAt: new Date(sharedGame.updatedAt),
      publishers: [{ id: toDelete.id }, { id: coPublisher.id }],
      developers: [{ id: studio.id }],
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
    await savePublishers(...catalog);
    await api.db.getRepository(Developer).insert({
      ...studio,
      createdAt: new Date(studio.createdAt),
      updatedAt: new Date(studio.updatedAt),
    });
    await api.db.getRepository(Game).save([
      {
        ...witcher,
        completionDate: new Date(2024, 1, 29),
        createdAt: new Date(witcher.createdAt),
        updatedAt: new Date(witcher.updatedAt),
        publishers: [{ id: cdProjekt.id }, { id: keepComment.id }],
        developers: [{ id: studio.id }],
      },
      {
        ...dawn,
        createdAt: new Date(dawn.createdAt),
        updatedAt: new Date(dawn.updatedAt),
        publishers: [
          cdProjekt,
          keepComment,
          rolledBackDelete,
          ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
            forUpdate,
            forDelete,
          ]),
          ...invalidUpdates.map(({ original }) => original),
        ].map(({ id }) => ({ id })),
      },
    ]);
    await saveSharedGame();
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

  function readPublisher(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/publishers/${id}`)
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
    const { photo } = body as PublisherBody;
    if (!photo) throw new Error('В ответе нет логотипа');
    expect(photo).toMatch(/^\/uploads\/publishers\/[a-f0-9-]{36}\.png$/);
    return photo;
  }

  function editPublisher(id: string) {
    return request(api.server)
      .patch(`/publishers/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function rejectDuplicateNameAtCommit(write: () => Promise<void>) {
    // PostgreSQL проверяет уникальность названия только на COMMIT.
    await api.db
      .query(`ALTER TABLE "publisher" ADD CONSTRAINT test_reject_publisher_write
        UNIQUE ("fullName") DEFERRABLE INITIALLY DEFERRED`);
    try {
      await write();
    } finally {
      await api.db.query(
        'ALTER TABLE "publisher" DROP CONSTRAINT test_reject_publisher_write',
      );
    }
  }

  function deletePublisher(id: string) {
    return request(api.server)
      .delete(`/publishers/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  describe('OpenAPI издателей', () => {
    let document: OpenAPIObject;
    const uuidV4Pattern: unknown = expect.stringContaining('-4[0-9a-fA-F]');
    const listItemRef = { $ref: '#/components/schemas/PublisherListItemDto' };
    const publisherRef = { $ref: '#/components/schemas/PublisherDto' };
    const statsRef = { $ref: '#/components/schemas/PublisherStatsDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает поиск, сортировку и лимит на единственном маршруте списка', () => {
      expect(document.paths['/publishers/search']).toBeUndefined();
      expect(document.paths['/publishers']?.get?.parameters).toMatchObject([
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
      { method: 'post', path: '/publishers', dto: 'CreatePublisherDto' },
      { method: 'patch', path: '/publishers/{id}', dto: 'UpdatePublisherDto' },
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
        path: '/publishers',
        status: 200,
        schema: { type: 'array', items: listItemRef },
        errors: [403, 422],
      },
      {
        method: 'get',
        path: '/publishers/stats',
        status: 200,
        schema: statsRef,
        errors: [403],
      },
      {
        method: 'get',
        path: '/publishers/{id}',
        status: 200,
        schema: publisherRef,
        errors: [403, 404],
      },
      {
        method: 'post',
        path: '/publishers',
        status: 201,
        schema: publisherRef,
        errors: [400, 403, 415, 422],
      },
      {
        method: 'patch',
        path: '/publishers/{id}',
        status: 200,
        schema: publisherRef,
        errors: [400, 403, 404, 415, 422],
      },
      {
        method: 'delete',
        path: '/publishers/{id}',
        status: 204,
        schema: null,
        errors: [403, 404],
      },
    ] as const)(
      'описывает Bearer, статус $status и схемы ответов $method $path',
      ({ method, path, status, schema, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path === '/publishers/{id}') {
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

    it.each(['PublisherListItemDto', 'PublisherDto'])(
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

    it('требует массив PublisherGameDto только в карточке издателя', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.PublisherListItemDto).not.toHaveProperty(
        'properties.games',
      );
      expect(schemas?.PublisherDto).toHaveProperty(
        'required',
        expect.arrayContaining(['games']),
      );
      expect(schemas?.PublisherDto).toHaveProperty('properties.games', {
        type: 'array',
        description: 'Игры издателя по возрастанию ID',
        items: { $ref: '#/components/schemas/PublisherGameDto' },
      });
    });

    it('описывает календарную дату, числа и обязательные поля вложенной игры без обратных ссылок', () => {
      const game = document.components?.schemas?.PublisherGameDto;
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
      expect(game).toHaveProperty('properties', properties);
      expect(game).toHaveProperty(
        'required',
        expect.arrayContaining(Object.keys(properties)),
      );
    });

    it('описывает издателей в игре отдельной схемой без обратных ссылок', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.Game).toHaveProperty('properties.publishers.items', {
        $ref: '#/components/schemas/GamePublisherDto',
      });
      const publisher = schemas?.GamePublisherDto;
      expect(publisher).toHaveProperty(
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
      expect(publisher).toMatchObject({
        properties: {
          id: { type: 'string', format: 'uuid' },
          fullName: { type: 'string' },
          photo: { type: 'string', nullable: true },
          comment: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      });
      expect(publisher).not.toHaveProperty('properties.games');
      expect(publisher).not.toHaveProperty('properties.photoId');
    });

    it('описывает total как обязательное неотрицательное целое', () => {
      expect(document.components?.schemas?.PublisherStatsDto).toMatchObject({
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      });
    });

    it('исключает PUT из контракта', () => {
      expect(document.paths['/publishers/{id}']?.put).toBeUndefined();
    });
  });

  describe('GET /publishers', () => {
    checkReadAccess('/publishers');

    it.each(readers)(
      'возвращает всех издателей без игр для роли %s',
      async (role) => {
        const response = await request(api.server)
          .get('/publishers')
          .auth(actors[role].token, { type: 'bearer' })
          .expect('Content-Type', /json/)
          .expect(200);
        expectCatalog(response.body);
      },
    );

    it.each([
      {
        order: 'по названию по умолчанию',
        query: { limit: 1 },
        expected: [aurora],
      },
      {
        order: 'по названию по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        expected: [aurora, cdProjekt],
      },
      {
        order: 'по названию по убыванию',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        expected: [removable, editable],
      },
      {
        order: 'от самого раннего',
        query: { sortBy: 'createdAt', sortOrder: 'ASC', limit: 1 },
        expected: [cdProjekt],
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
          .get('/publishers')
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
      ...['unknown', ['fullName', 'createdAt']].map((sortBy) => ({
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
        query: { q: 'Indie' },
        error: validation('q', 'property q should not exist'),
      },
      {
        query: { search: ['CD', 'Blue'] },
        error: validation('search', 'search must be a string'),
      },
      {
        query: { search: '   ' },
        error: validation('search', 'Строка поиска не может быть пустой'),
      },
    ])('отклоняет недопустимые параметры $query', async ({ query, error }) => {
      await request(api.server)
        .get('/publishers')
        .auth(actors.user.token, { type: 'bearer' })
        .query(query)
        .expect(422, error);
    });

    it('возвращает ошибки всех неверных параметров', async () => {
      await request(api.server)
        .get('/publishers')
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

  describe('GET /publishers/stats', () => {
    checkReadAccess('/publishers/stats');

    it.each(readers)(
      'возвращает точное число издателей для роли %s',
      async (role) => {
        await request(api.server)
          .get('/publishers/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: catalog.length });
      },
    );
  });

  describe('GET /publishers с поиском по названию', () => {
    checkReadAccess('/publishers?search=Projekt');

    it.each(readers)(
      'для роли %s ищет подстроку без учёта регистра только в названии',
      async (role) => {
        await request(api.server)
          .get('/publishers')
          .auth(actors[role].token, { type: 'bearer' })
          .query({ search: 'rOjEk' })
          .expect(200, [cdProjekt, projektBlue]);
      },
    );

    it('без limit возвращает все совпадения по алфавиту, в том числе после десятого', async () => {
      await request(api.server)
        .get('/publishers')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Indie' })
        .expect(200, indie);
    });

    it('применяет сортировку и лимит к отфильтрованным издателям', async () => {
      await request(api.server)
        .get('/publishers')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ search: 'Indie', sortOrder: 'DESC', limit: 2 })
        .expect(200, indie.toReversed().slice(0, 2));
    });

    it('при одинаковой дате создания упорядочивает совпадения по ID', async () => {
      const byId = indie.toSorted((a, b) => a.id.localeCompare(b.id));
      await request(api.server)
        .get('/publishers')
        .auth(actors.guest.token, { type: 'bearer' })
        .query({ search: 'Indie', sortBy: 'createdAt' })
        .expect(200, byId);
    });

    it.each(['Нет такого издателя', '%', '_'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await request(api.server)
          .get('/publishers')
          .auth(actors.guest.token, { type: 'bearer' })
          .query({ search })
          .expect(200, []);
      },
    );

    it('не обслуживает старый адрес поиска', async () => {
      await request(api.server)
        .get('/publishers/search?q=Indie')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, notFound('search'));
    });
  });

  describe('GET /publishers/:id', () => {
    checkReadAccess(`/publishers/${cdProjekt.id}`);

    it.each(readers)(
      'для роли %s возвращает карточку с играми без обратных ссылок',
      async (role) => {
        await readPublisher(cdProjekt.id, role).expect(200, {
          ...cdProjekt,
          games: linkedGames,
        });
      },
    );

    it('возвращает пустой массив games для издателя без игр', async () => {
      await readPublisher(aurora.id).expect(200, { ...aurora, games: [] });
    });

    it.each(readers.flatMap((role) => missingIds.map((id) => ({ role, id }))))(
      'для роли $role сообщает об отсутствии издателя с ID $id',
      async ({ role, id }) => {
        await readPublisher(id, role).expect(404, notFound(id));
      },
    );
  });

  describe('POST /publishers', () => {
    const fullName = 'Larian Studios';

    function createWithPhoto(photoId: string, name = fullName) {
      return request(api.server)
        .post('/publishers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: name, photoId });
    }

    afterEach(async () => {
      const publishers = api.db.getRepository(Publisher);
      const created = await publishers.findBy({ fullName });
      await publishers.delete({ fullName });
      for (const { photo } of created) {
        if (photo?.startsWith('/uploads/publishers/')) {
          await rm(photo.slice(1), { force: true });
        }
      }
    });

    it.each(rejectedWrites)(
      'не создаёт издателя $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/publishers'))
          .send({ fullName })
          .expect(error.status, error);
        await request(api.server)
          .get('/publishers')
          .auth(actors.admin.token, { type: 'bearer' })
          .query({ search: fullName })
          .expect(200, []);
      },
    );

    it('проверяет права гостя до валидации пустого тела', async () => {
      await request(api.server)
        .post('/publishers')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it.each([
      { description: 'с комментарием', fields: { comment: 'Издатель' } },
      { description: 'только с названием', fields: {} },
      {
        description: 'с явными null',
        fields: { comment: null, photoId: null },
      },
    ])(
      'возвращает созданного издателя $description в формате карточки',
      async ({ fields }) => {
        const response = await request(api.server)
          .post('/publishers')
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ fullName, ...fields })
          .expect(201);
        const created = response.body as PublisherBody;
        expect(created).toEqual({
          id: uuid,
          fullName,
          comment: fields.comment ?? null,
          photo: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          games: [],
        });
        await readPublisher(created.id).expect(200, created);
      },
    );

    it('отклоняет повреждённый JSON с ошибкой API', async () => {
      const response = await request(api.server)
        .post('/publishers')
        .auth(actors.admin.token, { type: 'bearer' })
        .type('json')
        .send('{"fullName":')
        .expect(400);
      expect(response.body).toHaveProperty(
        'message',
        expect.stringMatching(/\S/),
      );
      expect(response.body).toMatchObject({ status: 400, violations: {} });
    });

    it.each([
      { role: 'user', status: 403, message: 'Admin access required' },
      { role: 'admin', status: 415, message: 'Ожидается application/json' },
    ] as const)(
      'отклоняет multipart от $role со статусом $status',
      async ({ role, status, message }) => {
        await request(api.server)
          .post('/publishers')
          .auth(actors[role].token, { type: 'bearer' })
          .field('fullName', fullName)
          .attach('photo', PNG_IMAGE, 'logo.png')
          .expect(status, { status, message, violations: {} });
      },
    );

    it.each([
      { filename: 'logo.png', bytes: PNG_IMAGE, type: 'image/png' },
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
        const { photo } = response.body as PublisherBody;
        if (!photo) throw new Error('В ответе нет логотипа');
        expect(photo).toMatch(/^\/uploads\/publishers\/[a-f0-9-]{36}\.[a-z]+$/);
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
      const path = await photoPath(photoId);
      await createWithPhoto(photoId, '').expect(422);
      await request(api.server).get(`/${path}`).expect(404);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      const response = await createWithPhoto(photoId).expect(201);
      const created = response.body as PublisherBody;
      expect(created).toEqual({
        id: uuid,
        fullName,
        photo: publicPhoto(created),
        comment: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        games: [],
      });
      await readPublisher(created.id).expect(200, created);
      await request(api.server).get(`/files/${photoId}`).expect(404);
      await request(api.server)
        .get(publicPhoto(created))
        .expect(200, PNG_IMAGE);
    });

    it('после отката создания позволяет повторить запрос с той же загрузкой', async () => {
      const photoId = await uploadPhoto();

      await rejectDuplicateNameAtCommit(async () => {
        await createWithPhoto(photoId, cdProjekt.fullName).expect(500, {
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

    it('при одновременном создании двух издателей привязывает загрузку ровно один раз', async () => {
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
        .get('/publishers')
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

    it('требует название при создании издателя', async () => {
      await request(api.server)
        .post('/publishers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({})
        .expect(422, validation('fullName', 'fullName must be a string'));
    });

    it.each(invalidFields)('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/publishers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName, ...fields })
        .expect(422, error);
      await request(api.server)
        .get('/publishers/stats')
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200, { total: catalog.length });
    });

    it('возвращает нарушения обоих полей с первой ошибкой в message', async () => {
      await request(api.server)
        .post('/publishers')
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
  });

  describe('PATCH /publishers/:id', () => {
    it('не изменяет издателя через прежний PUT с FormData', async () => {
      await request(api.server)
        .put(`/publishers/${legacyEdit.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .field('removePhoto', 'true')
        .expect(404);
      await readPublisher(legacyEdit.id).expect(200, {
        ...legacyEdit,
        games: [],
      });
    });

    it('проверяет право записи до валидации полей', async () => {
      await request(api.server)
        .patch(`/publishers/${deniedEdit.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .send({ fullName: null })
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
      await readPublisher(deniedEdit.id).expect(200, {
        ...deniedEdit,
        games: [],
      });
    });

    it('отклоняет массив вместо объекта без изменения карточки', async () => {
      await editPublisher(arrayEdit.id).send([]).expect(422);
      await readPublisher(arrayEdit.id).expect(200, {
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
          const response = await editPublisher(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({
            ...original,
            updatedAt: timestamp,
            games: [],
          });
          const { updatedAt } = response.body as PublisherBody;
          expect(Date.parse(updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readPublisher(original.id).expect(200, response.body);
        } finally {
          await savePublishers(original);
        }
      },
    );

    it.each(rejectedWrites)(
      'не изменяет издателя $reason',
      async ({ authorize, error, forUpdate }) => {
        await authorize(
          request(api.server).patch(`/publishers/${forUpdate.id}`),
        )
          .send({ fullName: 'Подмена' })
          .expect(error.status, error);
        await readPublisher(forUpdate.id).expect(200, {
          ...forUpdate,
          games: [dawn],
        });
      },
    );

    it.each([
      {
        result: 'меняет название и комментарий',
        original: editable,
        games: [],
        fields: { fullName: 'Valve Corporation', comment: 'Новый комментарий' },
      },
      {
        result: 'при переименовании сохраняет комментарий и обе игры',
        original: keepComment,
        games: linkedGames,
        fields: { fullName: 'Frost Games' },
      },
      {
        result: 'очищает комментарий по null и сохраняет название',
        original: clearComment,
        games: [],
        fields: { comment: null },
      },
    ])(
      'по запросу администратора $result',
      async ({ original, fields, games }) => {
        try {
          const response = await editPublisher(original.id)
            .send(fields)
            .expect(200);
          expect(response.body).toEqual({
            ...original,
            ...fields,
            games,
            updatedAt: timestamp,
          });
          const { updatedAt } = response.body as PublisherBody;
          expect(Date.parse(updatedAt)).toBeGreaterThan(
            Date.parse(original.updatedAt),
          );
          await readPublisher(original.id).expect(200, response.body);
        } finally {
          await savePublishers(original);
        }
      },
    );

    it('сохраняет оба поля при одновременных частичных изменениях', async () => {
      const { id } = concurrentEdit;
      const fullName = 'Cloud Games';
      const comment = 'Новый комментарий';
      try {
        const responses = await Promise.all([
          editPublisher(id).send({ fullName }).expect(200),
          editPublisher(id).send({ comment }).expect(200),
        ]);
        const updates = responses.map(
          ({ body }) => (body as PublisherBody).updatedAt,
        );
        expect(updates[0]).not.toBe(updates[1]);
        await readPublisher(id).expect(200, {
          ...concurrentEdit,
          fullName,
          comment,
          updatedAt: updates.sort().at(-1),
          games: [],
        });
      } finally {
        await savePublishers(concurrentEdit);
      }
    });

    it('отказывает гостю до проверки формата запроса и поиска издателя', async () => {
      await request(api.server)
        .patch(`/publishers/${MISSING_ID}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .field('fullName', 'Подмена')
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('отклоняет multipart без изменения издателя', async () => {
      await editPublisher(multipartEdit.id)
        .field('fullName', 'Подмена')
        .expect(415, {
          status: 415,
          message: 'Ожидается application/json',
          violations: {},
        });
      await readPublisher(multipartEdit.id).expect(200, {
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
        const initial = await editPublisher(id)
          .send({ photoId: first })
          .expect(200);
        const firstUrl = publicPhoto(initial.body);
        await editPublisher(id)
          .send({ photoId: first })
          .expect(422, validation('photoId', 'Логотип недоступен'));
        await readPublisher(id).expect(200, initial.body);
        const kept = await editPublisher(id)
          .send({ comment: 'Новый комментарий' })
          .expect(200);
        expect(kept.body).toHaveProperty('photo', firstUrl);
        await request(api.server).get(firstUrl).expect(200, PNG_IMAGE);
        const changed = await editPublisher(id)
          .send({ photoId: second })
          .expect(200);
        const secondUrl = publicPhoto(changed.body);
        expect(secondUrl).not.toBe(firstUrl);
        await request(api.server).get(firstUrl).expect(404);
        await expect(access(firstPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        await request(api.server).get(secondUrl).expect(200, PNG_IMAGE);
        const cleared = await editPublisher(id)
          .send({ photoId: null })
          .expect(200);
        expect(cleared.body).toHaveProperty('photo', null);
        await readPublisher(id).expect(200, cleared.body);
        await request(api.server)
          .get(secondUrl)
          .set('If-None-Match', '*')
          .expect(404);
        await expect(access(secondPath)).rejects.toMatchObject({
          code: 'ENOENT',
        });
      } finally {
        await savePublishers(photoEdit);
      }
    });

    it('снимает привязку, даже если прежний логотип нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoEdit;
      try {
        const updated = await editPublisher(id)
          .send({ photoId: null })
          .expect(200);
        expect(updated.body).toHaveProperty('photo', null);
        await readPublisher(id).expect(200, updated.body);
      } finally {
        await savePublishers(legacyPhotoEdit);
      }
    });

    it('при недоступной загрузке сохраняет название и прежний логотип', async () => {
      const { id } = failedPhotoEdit;
      const photoId = await uploadPhoto();
      try {
        const saved = await editPublisher(id).send({ photoId }).expect(200);
        await editPublisher(id)
          .send({ fullName: 'Подмена', photoId: MISSING_ID })
          .expect(422, validation('photoId', 'Логотип недоступен'));
        await readPublisher(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editPublisher(id).send({ photoId: null });
        await savePublishers(failedPhotoEdit);
      }
    });

    it('при пропаже оригинала возвращает 500 и позволяет повторить PATCH с тем же photoId', async () => {
      const { id } = missingOriginalEdit;
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      await rm(path);
      try {
        await editPublisher(id)
          .send({ photoId, comment: 'Подмена' })
          .expect(500, {
            status: 500,
            message: 'Internal server error',
            violations: {},
          });
        await readPublisher(id).expect(200, {
          ...missingOriginalEdit,
          games: [],
        });

        await writeFile(path, PNG_IMAGE, { flag: 'wx' });
        const retried = await editPublisher(id).send({ photoId }).expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editPublisher(id).send({ photoId: null });
        await savePublishers(missingOriginalEdit);
      }
    });

    it('при отказе БД сохраняет прежний логотип и позволяет повторить замену с тем же ID', async () => {
      const { id } = rolledBackEdit;
      const previous = await uploadPhoto();
      const next = await uploadPhoto();
      const saved = await editPublisher(id)
        .send({ photoId: previous })
        .expect(200);
      const before = new Set(await readdir('uploads/publishers'));
      try {
        await rejectDuplicateNameAtCommit(async () => {
          await editPublisher(id)
            .send({ fullName: cdProjekt.fullName, photoId: next })
            .expect(500, {
              status: 500,
              message: 'Internal server error',
              violations: {},
            });
        });
        await readPublisher(id).expect(200, saved.body);
        await request(api.server)
          .get(publicPhoto(saved.body))
          .expect(200, PNG_IMAGE);
        expect(new Set(await readdir('uploads/publishers'))).toEqual(before);
        await request(api.server).get(`/files/${next}`).expect(404);
        const retried = await editPublisher(id)
          .send({ photoId: next })
          .expect(200);
        await request(api.server)
          .get(publicPhoto(retried.body))
          .expect(200, PNG_IMAGE);
      } finally {
        await editPublisher(id).send({ photoId: null });
        await savePublishers(rolledBackEdit);
      }
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await editPublisher(original.id)
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await readPublisher(original.id).expect(200, {
          ...original,
          games: [dawn],
        });
      },
    );

    it.each(missingIds)(
      'сообщает об отсутствии издателя с ID %s',
      async (id) => {
        await editPublisher(id)
          .send({ fullName: 'Новое название' })
          .expect(404, notFound(id));
      },
    );

    it('проверяет существование издателя до получения временного файла', async () => {
      await editPublisher(MISSING_ID)
        .send({ photoId: MISSING_ID })
        .expect(404, notFound(MISSING_ID));
    });
  });

  it.each(sharedPhotos)(
    'сохраняет общий файл до снятия последней привязки ($operation)',
    async ({ operation, photo, first, second }) => {
      await mkdir('uploads/publishers', { recursive: true });
      await writeFile(photo.slice(1), PNG_IMAGE);
      try {
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        if (operation === 'удаление карточки') {
          await request(api.server)
            .delete(`/publishers/${first.id}`)
            .auth(actors.admin.token, { type: 'bearer' })
            .expect(204);
        } else {
          const photoId = operation === 'замена' ? await uploadPhoto() : null;
          await editPublisher(first.id).send({ photoId }).expect(200);
        }

        const remaining = await readPublisher(second.id).expect(200);
        expect(remaining.body).toHaveProperty('photo', photo);
        await request(api.server).get(photo).expect(200, PNG_IMAGE);
        await editPublisher(second.id).send({ photoId: null }).expect(200);
        await request(api.server).get(photo).expect(404);
      } finally {
        if (operation === 'замена') {
          await editPublisher(first.id).send({ photoId: null });
        }
        await savePublishers(first, second);
        await rm(photo.slice(1), { force: true });
      }
    },
  );

  describe('DELETE /publishers/:id', () => {
    it('при отказе БД на COMMIT сохраняет издателя и его логотип', async () => {
      const { id } = rolledBackDelete;
      const photoId = await uploadPhoto();
      // Отложенный внешний ключ позволяет выполнить DELETE, но отклоняет COMMIT.
      await api.db.query(`CREATE TABLE test_publisher_reference (
        publisher_id uuid REFERENCES "publisher" ("id") DEFERRABLE INITIALLY DEFERRED
      )`);
      try {
        await api.db.query('INSERT INTO test_publisher_reference VALUES ($1)', [
          id,
        ]);
        const saved = await editPublisher(id).send({ photoId }).expect(200);
        const url = publicPhoto(saved.body);
        expect(saved.body).toHaveProperty('games', [dawn]);

        await deletePublisher(id).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
        await readPublisher(id).expect(200, saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
      } finally {
        await api.db.query('DROP TABLE test_publisher_reference');
        await editPublisher(id).send({ photoId: null });
        await savePublishers(rolledBackDelete);
      }
    });

    it('удаляет издателя, даже если его логотип нельзя удалить из чужого каталога', async () => {
      const { id } = legacyPhotoDelete;
      try {
        await deletePublisher(id).expect(204, '');
        await readPublisher(id).expect(404, notFound(id));
      } finally {
        await savePublishers(legacyPhotoDelete);
      }
    });

    it('закрывает публичный доступ к логотипу после удаления издателя', async () => {
      const photoId = await uploadPhoto();
      const path = await photoPath(photoId);
      try {
        const saved = await editPublisher(photoDelete.id)
          .send({ photoId })
          .expect(200);
        const url = publicPhoto(saved.body);
        await request(api.server).get(url).expect(200, PNG_IMAGE);
        await deletePublisher(photoDelete.id).expect(204, '');
        await request(api.server).get(url).expect(404);
        await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
      } finally {
        await savePublishers(photoDelete);
      }
    });

    it.each(rejectedWrites)(
      'не удаляет издателя $reason',
      async ({ authorize, error, forDelete }) => {
        await authorize(
          request(api.server).delete(`/publishers/${forDelete.id}`),
        ).expect(error.status, error);
        await readPublisher(forDelete.id).expect(200, {
          ...forDelete,
          games: [dawn],
        });
      },
    );

    it('удаляет издателя по запросу администратора и возвращает пустое тело', async () => {
      try {
        const response = await deletePublisher(removable.id).expect(204, '');
        expect(response.headers).not.toHaveProperty('content-type');
        await readPublisher(removable.id).expect(404, notFound(removable.id));
      } finally {
        await savePublishers(removable);
      }
    });

    it('при удалении издателя сохраняет игру, её разработчика и другого издателя', async () => {
      const readGame = () =>
        request(api.server)
          .get(`/games/${sharedGame.id}`)
          .auth(actors.guest.token, { type: 'bearer' });
      const before = await readGame().expect(200);
      expect(before.body).toHaveProperty(
        'publishers',
        expect.arrayContaining([toDelete, coPublisher]),
      );
      expect(before.body).toHaveProperty('developers', [studio]);
      try {
        await deletePublisher(toDelete.id).expect(204, '');
        await readPublisher(toDelete.id).expect(404, notFound(toDelete.id));
        await readGame().expect(200, {
          ...sharedGame,
          publishers: [coPublisher],
          developers: [studio],
        });
        await readPublisher(coPublisher.id).expect(200, {
          ...coPublisher,
          games: [sharedGame],
        });
      } finally {
        await savePublishers(toDelete);
        await saveSharedGame();
      }
    });

    it.each(missingIds)(
      'сообщает об отсутствии издателя с ID %s',
      async (id) => {
        await deletePublisher(id).expect(404, notFound(id));
      },
    );
  });
});
