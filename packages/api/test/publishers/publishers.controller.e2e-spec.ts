import request from 'supertest';
import { Game } from '../../src/games/entities/game.entity';
import { Publisher } from '../../src/publishers/entities/publisher.entity';
import { User, UserRole } from '../../src/users/entities/user.entity';
import {
  type Actors,
  createActor,
  createActors,
  expiredToken,
  MISSING_ID,
  PNG_IMAGE,
  startApi,
  type TestApi,
} from '../support/api';

const readers = [
  { role: 'guest', reader: 'гостю' },
  { role: 'user', reader: 'пользователю' },
  { role: 'admin', reader: 'администратору' },
] as const;
const missingIds = [MISSING_ID, 'not-a-uuid'];
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function publisherBody(publisher: Publisher) {
  return {
    id: publisher.id,
    fullName: publisher.fullName,
    comment: publisher.comment,
    photo: publisher.photo,
    createdAt: publisher.createdAt.toISOString(),
    updatedAt: publisher.updatedAt.toISOString(),
  };
}

type PublisherBody = ReturnType<typeof publisherBody>;
type WithPhoto = PublisherBody & { photo: string };

function expectPublishers(result: PublisherBody[], expected: Publisher[]) {
  expect(result).toHaveLength(expected.length);
  expect(result).toEqual(expect.arrayContaining(expected.map(publisherBody)));
}

function notFound(id: string) {
  return {
    status: 404,
    message: `Издатель с ID ${id} не найден`,
    violations: {},
  };
}

function invalid(field: string, violation: string, message = violation) {
  return { status: 422, message, violations: { [field]: violation } };
}

const invalidFields = [
  {
    reason: 'число в названии',
    fields: { fullName: 123 },
    error: invalid('fullName', 'fullName must be a string'),
  },
  {
    reason: 'массив вместо комментария',
    fields: { comment: [] },
    error: invalid('comment', 'comment must be a string'),
  },
  {
    reason: 'неизвестное поле',
    fields: { extra: true },
    error: invalid('property', 'property extra should not exist'),
  },
  {
    reason: 'идентификатор в теле запроса',
    fields: { id: MISSING_ID },
    error: invalid('property', 'property id should not exist'),
  },
  {
    reason: 'путь к логотипу вместо файла',
    fields: { photo: '/uploads/publishers/logo.png' },
    error: invalid('property', 'property photo should not exist'),
  },
  {
    reason: 'передачу связей с играми в теле издателя',
    fields: { games: [] },
    error: invalid('property', 'property games should not exist'),
  },
];

describe('PublishersController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveToken: string;
  let catalog: Publisher[];
  let cdProjekt: Publisher;
  let toRename: Publisher;
  let toClear: Publisher;
  let toDelete: Publisher;
  let coPublisher: Publisher;
  let withoutGames: Publisher;
  let keep: Publisher & { photo: string };
  let remove: Publisher & { photo: string };
  let witcher: Game;
  let dawn: Game;
  let sharedGame: Game;

  const unauthorized = [
    {
      reason: 'без токена',
      token: () => null,
      status: 401,
      message: 'Authorization token required',
    },
    {
      reason: 'с невалидным токеном',
      token: () => 'invalid-token',
      status: 401,
      message: 'Invalid token',
    },
    {
      reason: 'с просроченным токеном',
      token: () => expiredToken(actors.admin),
      status: 401,
      message: 'Token expired',
    },
    {
      reason: 'с токеном отключённого администратора',
      token: () => inactiveToken,
      status: 401,
      message: 'User not found or inactive',
    },
  ];

  const deniedWrites = [
    ...unauthorized,
    ...(['guest', 'user'] as const).map((role) => ({
      reason: `с ролью ${role.toUpperCase()}`,
      token: () => actors[role].token,
      status: 403,
      message: 'Admin access required',
    })),
  ];

  function expectDenied(
    pending: request.Test,
    { token, status, message }: (typeof deniedWrites)[number],
  ) {
    const bearer = token();
    if (bearer !== null) pending.auth(bearer, { type: 'bearer' });
    return pending.expect(status, { status, message, violations: {} });
  }

  function readPublisher(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/publishers/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  function search(q: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get('/publishers/search')
      .query({ q })
      .auth(actors[role].token, { type: 'bearer' });
  }

  function deletePublisher(id: string) {
    return request(api.server)
      .delete(`/publishers/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function createWithPhoto(fullName: string, fileName: string) {
    const response = await request(api.server)
      .post('/publishers')
      .auth(actors.admin.token, { type: 'bearer' })
      .field('fullName', fullName)
      .attach('photo', PNG_IMAGE, fileName)
      .expect(201);
    return response.body as WithPhoto;
  }

  async function expectLogo(path: string) {
    const image = await request(api.server)
      .get(path)
      .expect('Content-Type', 'image/png')
      .expect(200);
    expect(image.body).toEqual(PNG_IMAGE);
  }

  function gameBody(game: Game) {
    return {
      id: game.id,
      title: game.title,
      completionDate: game.completionDate?.toISOString().slice(0, 10) ?? null,
      playTimeHours: game.playTimeHours,
      rating: game.rating,
      comment: game.comment,
      cover: game.cover,
      createdAt: game.createdAt.toISOString(),
      updatedAt: game.updatedAt.toISOString(),
    };
  }

  function linkedPublisher() {
    return { ...publisherBody(cdProjekt), games: [gameBody(witcher)] };
  }

  async function uploadLogo(publisher: Publisher) {
    const response = await request(api.server)
      .put(`/publishers/${publisher.id}`)
      .auth(actors.admin.token, { type: 'bearer' })
      .attach('photo', PNG_IMAGE, `publishers-${publisher.id}.png`)
      .expect(200);
    const { photo, updatedAt } = response.body as WithPhoto;
    expect(photo).toMatch(/^\/uploads\/publishers\/[^/]+\.png$/);
    // После восстановления логотип доступен по новому адресу в каталоге.
    return Object.assign(publisher, { photo, updatedAt: new Date(updatedAt) });
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const inactive = await createActor(api, {
      username: 'former_admin',
      role: UserRole.ADMIN,
    });
    inactiveToken = inactive.token;
    await api.db.getRepository(User).update(inactive.id, { isActive: false });

    const publishers = api.db.getRepository(Publisher);
    const fixtures = [
      { fullName: 'CD Projekt', comment: 'Варшава' },
      { fullName: 'Aurora', comment: 'Партнёр CD Projekt' },
      { fullName: 'Zenith', comment: 'Старый комментарий' },
      { fullName: 'Projekt Blue', comment: null },
      { fullName: 'Mint', comment: null },
      { fullName: 'North', comment: null },
      ...Array.from({ length: 11 }, (_, i) => ({
        fullName: `Indie ${String(11 - i).padStart(2, '0')}`,
        comment: null,
      })),
    ];
    catalog = await publishers.save(
      fixtures.map((fields, i) => {
        const createdAt = new Date(Date.UTC(2024, 0, i + 1));
        return publishers.create({
          ...fields,
          photo: null,
          createdAt,
          updatedAt: createdAt,
        });
      }),
    );
    let mint: Publisher;
    let north: Publisher;
    [
      cdProjekt,
      toRename,
      toClear,
      toDelete,
      mint,
      north,
      coPublisher,
      withoutGames,
    ] = catalog;
    keep = await uploadLogo(mint);
    remove = await uploadLogo(north);

    const games = api.db.getRepository(Game);
    [witcher, dawn, sharedGame] = await games.save(
      games.create([
        {
          title: 'The Witcher',
          completionDate: new Date('2024-01-20T00:00:00Z'),
          rating: 90,
          playTimeHours: 42.5,
          publishers: [cdProjekt],
        },
        { title: 'Dawn', publishers: [toRename] },
        { title: 'Oceans', publishers: [toDelete, coPublisher] },
      ]),
    );
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /publishers', () => {
    async function list(
      query: {
        sortBy?: string;
        sortOrder?: string;
        limit?: number | string;
      } = {},
      role: keyof Actors = 'guest',
    ) {
      const response = await request(api.server)
        .get('/publishers')
        .auth(actors[role].token, { type: 'bearer' })
        .query(query)
        .expect(200)
        .expect('Content-Type', /json/);
      return response.body as PublisherBody[];
    }

    it.each(unauthorized)('отказывает в чтении списка $reason', (scenario) =>
      expectDenied(request(api.server).get('/publishers'), scenario),
    );

    it.each(readers)(
      'возвращает $reader всех издателей без вложенных игр',
      async ({ role }) => {
        expectPublishers(await list({}, role), catalog);
      },
    );

    it.each([
      { order: 'по умолчанию', query: { limit: 1 }, names: ['Aurora'] },
      {
        order: 'по названию от А до Я',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        names: ['Aurora', 'CD Projekt'],
      },
      {
        order: 'по названию от Я до А',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        names: ['Zenith', 'Projekt Blue'],
      },
      {
        order: 'по дате создания от старых к новым',
        query: { sortBy: 'createdAt', limit: 2 },
        names: ['CD Projekt', 'Aurora'],
      },
      {
        order: 'по дате создания от новых к старым',
        query: { sortBy: 'createdAt', sortOrder: 'DESC', limit: 2 },
        names: ['Indie 01', 'Indie 02'],
      },
    ])('применяет limit после сортировки $order', async ({ query, names }) => {
      const result = await list(query);
      expect(result.map(({ fullName }) => fullName)).toEqual(names);
    });

    it.each(['0', '-1', 'abc'])(
      'игнорирует недопустимый limit=%s',
      async (limit) => {
        expectPublishers(await list({ limit }), catalog);
      },
    );

    it('возвращает весь список при неизвестном поле сортировки', async () => {
      expectPublishers(await list({ sortBy: 'unknown' }), catalog);
    });

    it('при неизвестном направлении сортировки возвращает 500 без внутренних деталей', async () => {
      await request(api.server)
        .get('/publishers')
        .auth(actors.user.token, { type: 'bearer' })
        .query({ sortBy: 'fullName', sortOrder: 'invalid' })
        .expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
    });
  });

  describe('GET /publishers/stats', () => {
    it.each(unauthorized)(
      'отказывает в чтении статистики $reason',
      (scenario) =>
        expectDenied(request(api.server).get('/publishers/stats'), scenario),
    );

    it.each(readers)(
      'возвращает $reader общее число издателей с играми и без них',
      async ({ role }) => {
        await request(api.server)
          .get('/publishers/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: catalog.length });
      },
    );
  });

  describe('GET /publishers/search', () => {
    it.each(unauthorized)('отказывает в поиске $reason', (scenario) =>
      expectDenied(
        request(api.server).get('/publishers/search').query({ q: 'Projekt' }),
        scenario,
      ),
    );

    it.each(readers)(
      'возвращает $reader совпадения только по названию без учёта регистра',
      async ({ role }) => {
        const response = await search('rOjEk', role).expect(200);
        expectPublishers(response.body as PublisherBody[], [
          cdProjekt,
          toDelete,
        ]);
      },
    );

    it('возвращает только первые десять совпадений по алфавиту', async () => {
      const response = await search('Indie').expect(200);
      const results = response.body as PublisherBody[];
      expect(results.map(({ fullName }) => fullName)).toEqual([
        'Indie 01',
        'Indie 02',
        'Indie 03',
        'Indie 04',
        'Indie 05',
        'Indie 06',
        'Indie 07',
        'Indie 08',
        'Indie 09',
        'Indie 10',
      ]);
    });

    it('возвращает пустой массив при отсутствии совпадений', async () => {
      await search('Несуществующий издатель').expect(200, []);
    });

    it('возвращает пустой массив при пропуске q', async () => {
      await request(api.server)
        .get('/publishers/search')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, []);
    });
  });

  describe('GET /publishers/:id', () => {
    it.each(unauthorized)('отказывает в чтении карточки $reason', (scenario) =>
      expectDenied(
        request(api.server).get(`/publishers/${cdProjekt.id}`),
        scenario,
      ),
    );

    it.each(readers)(
      'возвращает $reader издателя с его игрой без обратных ссылок',
      async ({ role }) => {
        await readPublisher(cdProjekt.id, role).expect(200, linkedPublisher());
      },
    );

    it.each(missingIds)('возвращает 404 для ID %s', async (id) => {
      await readPublisher(id).expect(404, notFound(id));
    });
  });

  describe('POST /publishers', () => {
    it.each(deniedWrites)('не создаёт издателя $reason', async (scenario) => {
      const fullName = 'Forbidden Press';
      await expectDenied(
        request(api.server).post('/publishers').send({ fullName }),
        scenario,
      );
      await search(fullName).expect(200, []);
    });

    it('отказывает гостю до проверки обязательного названия', async () => {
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
      {
        fields: { fullName: 'Larian Studios', comment: 'Издатель' },
        description: 'с комментарием',
      },
      { fields: { fullName: 'Valve' }, description: 'только с названием' },
    ])(
      'сохраняет созданного администратором издателя $description',
      async ({ fields }) => {
        const response = await request(api.server)
          .post('/publishers')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(fields)
          .expect(201);
        const created = response.body as PublisherBody;
        try {
          expect(created.id).toMatch(uuid);
          expect(created.createdAt).toMatch(timestamp);
          expect(created.updatedAt).toMatch(timestamp);
          expect(created).toEqual({
            id: created.id,
            comment: null,
            ...fields,
            photo: null,
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
          });
          await readPublisher(created.id).expect(200, {
            ...created,
            games: [],
          });
        } finally {
          await deletePublisher(created.id).expect(200);
        }
      },
    );

    it('публикует загруженный администратором логотип по адресу из карточки', async () => {
      const created = await createWithPhoto('Logo Press', 'publishers-e2e.png');
      try {
        expect(created.fullName).toBe('Logo Press');
        expect(created.photo).toMatch(/^\/uploads\/publishers\/[^/]+\.png$/);
        await readPublisher(created.id).expect(200, { ...created, games: [] });
        await expectLogo(created.photo);
      } finally {
        await deletePublisher(created.id).expect(200);
      }
    });

    it.each([
      ...invalidFields,
      {
        reason: 'пропуск названия',
        fields: { fullName: undefined },
        error: invalid('fullName', 'fullName must be a string'),
      },
      {
        reason: 'null вместо названия',
        fields: { fullName: null },
        error: invalid('fullName', 'fullName must be a string'),
      },
      {
        reason: 'название из пробелов',
        fields: { fullName: '   ' },
        error: invalid(
          'fullName',
          'Название издателя обязательно',
          'Произошла ошибка при создании издателя',
        ),
      },
    ])('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/publishers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: 'Invalid Press', ...fields })
        .expect(422, error);
      await request(api.server)
        .get('/publishers/stats')
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200, { total: catalog.length });
    });
  });

  describe('PUT /publishers/:id', () => {
    it.each(deniedWrites)(
      'сохраняет прежние данные издателя $reason',
      async (scenario) => {
        await expectDenied(
          request(api.server)
            .put(`/publishers/${cdProjekt.id}`)
            .send({ fullName: 'Новое название' }),
          scenario,
        );
        await readPublisher(cdProjekt.id).expect(200, linkedPublisher());
      },
    );

    function update(id: string) {
      return request(api.server)
        .put(`/publishers/${id}`)
        .auth(actors.admin.token, { type: 'bearer' });
    }

    async function expectPartialUpdate(
      publisher: Publisher,
      fields: { fullName?: string; comment?: string | null },
      linkedGames: Game[],
    ) {
      try {
        const response = await update(publisher.id).send(fields).expect(200);
        const { updatedAt } = response.body as Pick<PublisherBody, 'updatedAt'>;
        expect(updatedAt).toMatch(timestamp);
        expect(Date.parse(updatedAt)).toBeGreaterThan(
          publisher.updatedAt.getTime(),
        );
        const games = linkedGames.map(gameBody);
        // PUT опускает непереданное название и возвращает null вместо прежнего комментария.
        expect(response.body).toEqual({
          id: publisher.id,
          createdAt: publisher.createdAt.toISOString(),
          updatedAt,
          photo: publisher.photo,
          comment: null,
          ...fields,
          games,
        });
        await readPublisher(publisher.id).expect(200, {
          ...publisherBody(publisher),
          ...fields,
          updatedAt,
          games,
        });
      } finally {
        await api.db.getRepository(Publisher).save(publisher);
      }
    }

    it('при переименовании администратором сохраняет комментарий и связь с игрой', async () => {
      await expectPartialUpdate(toRename, { fullName: 'Aurora Games' }, [dawn]);
    });

    it('очищает комментарий при передаче null без изменения названия', async () => {
      await expectPartialUpdate(toClear, { comment: null }, []);
    });

    describe('Логотип в multipart/form-data', () => {
      async function expectPhotoUpdate(
        publisher: Publisher,
        removePhoto: boolean,
      ) {
        const response = await update(publisher.id)
          .field('removePhoto', String(removePhoto))
          .expect(200);
        const { updatedAt } = response.body as Pick<PublisherBody, 'updatedAt'>;
        expect(updatedAt).toMatch(timestamp);
        const { fullName, ...rest } = publisherBody(publisher);
        const updated = {
          ...rest,
          photo: removePhoto ? null : publisher.photo,
          updatedAt,
          games: [],
        };
        expect(response.body).toEqual({ ...updated, removePhoto });
        await readPublisher(publisher.id).expect(200, { ...updated, fullName });
      }

      it('оставляет логотип доступным при removePhoto=false', async () => {
        try {
          await expectPhotoUpdate(keep, false);
          await expectLogo(keep.photo);
        } finally {
          await api.db.getRepository(Publisher).update(keep.id, {
            updatedAt: keep.updatedAt,
          });
        }
      });

      it('удаляет логотип из карточки и прекращает его раздачу при removePhoto=true', async () => {
        await expectLogo(remove.photo);
        try {
          await expectPhotoUpdate(remove, true);
          await request(api.server).get(remove.photo).expect(404);
        } finally {
          await uploadLogo(remove);
        }
      });
    });

    it.each([
      ...invalidFields,
      ...['   ', '', null].map((fullName) => ({
        reason: `название ${JSON.stringify(fullName)}`,
        fields: { fullName },
        error: invalid(
          'fullName',
          'Название издателя не может быть пустым',
          'Произошла ошибка при обновлении издателя',
        ),
      })),
    ])(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error }) => {
        await update(cdProjekt.id)
          .send({
            comment: 'Новый комментарий',
            ...fields,
          })
          .expect(422, error);
        await readPublisher(cdProjekt.id).expect(200, linkedPublisher());
      },
    );

    it.each(missingIds)('возвращает 404 для ID %s', async (id) => {
      await update(id)
        .send({ fullName: 'Новое название' })
        .expect(404, notFound(id));
    });
  });

  describe('DELETE /publishers/:id', () => {
    it.each(deniedWrites)(
      'оставляет издателя и его связи $reason',
      async (scenario) => {
        await expectDenied(
          request(api.server).delete(`/publishers/${cdProjekt.id}`),
          scenario,
        );
        await readPublisher(cdProjekt.id).expect(200, linkedPublisher());
      },
    );

    it('по запросу администратора удаляет издателя и возвращает пустое тело', async () => {
      try {
        await deletePublisher(withoutGames.id).expect(200, '');
        await readPublisher(withoutGames.id).expect(
          404,
          notFound(withoutGames.id),
        );
      } finally {
        await api.db.getRepository(Publisher).save(withoutGames);
      }
    });

    it('при удалении одного из двух издателей игра теряет обе связи', async () => {
      const readGame = () =>
        request(api.server)
          .get(`/games/${sharedGame.id}`)
          .auth(actors.guest.token, { type: 'bearer' });
      const before = await readGame().expect(200);
      expect(before.body).toHaveProperty(
        'publishers',
        expect.arrayContaining([
          publisherBody(toDelete),
          publisherBody(coPublisher),
        ]),
      );
      try {
        await deletePublisher(toDelete.id).expect(200, '');
        await readPublisher(toDelete.id).expect(404, notFound(toDelete.id));
        await readGame().expect(200, {
          ...gameBody(sharedGame),
          publishers: [],
          developers: [],
        });
        await readPublisher(coPublisher.id).expect(200, {
          ...publisherBody(coPublisher),
          games: [],
        });
      } finally {
        await api.db.getRepository(Publisher).save(toDelete);
        await api.db.getRepository(Game).save(sharedGame);
      }
    });

    it.each(missingIds)('возвращает 404 для ID %s', async (id) => {
      await deletePublisher(id).expect(404, notFound(id));
    });
  });
});
