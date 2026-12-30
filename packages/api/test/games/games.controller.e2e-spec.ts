import request from 'supertest';
import { Developer } from '../../src/developers/entities/developer.entity';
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

const readers = ['guest', 'user', 'admin'] as const;
const missingGames = [MISSING_ID, 'not-a-uuid'];
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function companyBody(company: Publisher | Developer) {
  return {
    id: company.id,
    fullName: company.fullName,
    comment: company.comment,
    photo: company.photo,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
  };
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
    publishers: game.publishers.map(companyBody),
    developers: game.developers.map(companyBody),
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

type GameBody = ReturnType<typeof gameBody>;
type CreatedGame = GameBody & { completionDate: string };

function notFound(id: string) {
  return { status: 404, message: `Игра с ID ${id} не найдена`, violations: {} };
}

function invalid(field: string, violation: string, message = violation) {
  return { status: 422, message, violations: { [field]: violation } };
}

// Для сообщений валидатора фильтр берёт первое слово в качестве ключа.
const invalidFields = [
  {
    reason: 'число в поле названия',
    fields: { title: 10 },
    error: invalid('title', 'title must be a string'),
  },
  {
    reason: 'неверный формат даты прохождения',
    fields: { completionDate: 'вчера' },
    error: invalid(
      'completionDate',
      'completionDate must be a valid ISO 8601 date string',
    ),
  },
  {
    reason: 'невалидный UUID издателя',
    fields: { publisherIds: ['invalid'] },
    error: invalid('each', 'each value in publisherIds must be a UUID'),
  },
  {
    reason: 'невалидный UUID разработчика',
    fields: { developerIds: ['invalid'] },
    error: invalid('each', 'each value in developerIds must be a UUID'),
  },
  {
    reason: 'неизвестное поле',
    fields: { extra: true },
    error: invalid('property', 'property extra should not exist'),
  },
  {
    reason: 'переданный в теле идентификатор игры',
    fields: { id: MISSING_ID },
    error: invalid('property', 'property id should not exist'),
  },
];

describe('GamesController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveToken: string;
  let publisher: Publisher;
  let otherPublisher: Publisher;
  let developer: Developer;
  let otherDeveloper: Developer;
  let catalog: Game[];
  let hades: Game;
  let unchanged: Game;
  let toEdit: Game;
  let toReplace: Game;
  let toClear: Game;
  let toDelete: Game;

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

  const missingRelations = [
    {
      reason: 'неизвестного издателя',
      fields: () => ({ publisherIds: [publisher.id, MISSING_ID] }),
      field: 'publisherIds',
      violation: `Издатели не найдены: ${MISSING_ID}`,
    },
    {
      reason: 'неизвестного разработчика',
      fields: () => ({ developerIds: [developer.id, MISSING_ID] }),
      field: 'developerIds',
      violation: `Разработчики не найдены: ${MISSING_ID}`,
    },
  ];

  function expectDenied(
    pending: request.Test,
    { token, status, message }: (typeof deniedWrites)[number],
  ) {
    const bearer = token();
    if (bearer !== null) pending.auth(bearer, { type: 'bearer' });
    return pending.expect(status, { status, message, violations: {} });
  }

  function readGame(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/games/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  async function listGames(
    query: {
      sortBy?: string;
      sortOrder?: string;
      limit?: number | string;
    } = {},
    role: keyof Actors = 'guest',
  ) {
    const response = await request(api.server)
      .get('/games')
      .auth(actors[role].token, { type: 'bearer' })
      .query(query)
      .expect(200);
    return response.body as GameBody[];
  }

  function expectCatalog(games: GameBody[]) {
    expect(games).toHaveLength(catalog.length);
    expect(games).toEqual(expect.arrayContaining(catalog.map(gameBody)));
  }

  function deleteGame(id: string) {
    return request(api.server)
      .delete(`/games/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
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

    [publisher, otherPublisher] = await api.db
      .getRepository(Publisher)
      .save([
        { fullName: 'Hades Publishing', comment: 'Издатель игры' },
        { fullName: 'Tunic Publishing' },
      ]);
    [developer, otherDeveloper] = await api.db
      .getRepository(Developer)
      .save([{ fullName: 'Supergiant Games' }, { fullName: 'Tunic Team' }]);

    const now = new Date();
    const games = api.db.getRepository(Game);
    const relations = { publishers: [publisher], developers: [developer] };
    catalog = await games.save(
      games.create([
        {
          title: 'Braid',
          completionDate: new Date('2008-08-06'),
          rating: null,
          playTimeHours: 15,
          publishers: [],
          developers: [],
        },
        {
          title: 'Hades',
          completionDate: new Date(now.getFullYear(), now.getMonth(), 1),
          rating: 95,
          playTimeHours: 14.5,
          comment: 'Первый побег',
          ...relations,
        },
        {
          title: 'Tunic',
          completionDate: new Date(now.getFullYear(), now.getMonth(), 0),
          rating: 0,
          playTimeHours: 10,
          publishers: [otherPublisher],
          developers: [otherDeveloper],
        },
        {
          title: 'Portal',
          completionDate: new Date('2020-05-01'),
          rating: 75,
          playTimeHours: 31.5,
          comment: 'Первое прохождение',
          ...relations,
        },
        {
          title: 'Journey',
          completionDate: new Date('2012-03-13'),
          rating: 80,
          playTimeHours: 2.5,
          ...relations,
        },
        {
          title: 'Limbo',
          completionDate: new Date('2010-07-21'),
          rating: null,
          playTimeHours: 5,
          ...relations,
        },
      ]),
    );
    [toDelete, hades, unchanged, toEdit, toReplace, toClear] = catalog;
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /games', () => {
    it.each(unauthorized)('отказывает в чтении каталога $reason', (scenario) =>
      expectDenied(request(api.server).get('/games'), scenario),
    );

    it.each(readers)(
      'возвращает для %s все игры с издателями и разработчиками',
      async (role) => {
        expectCatalog(await listGames({}, role));
      },
    );

    it.each([
      {
        order: 'по умолчанию от новых прохождений к старым',
        query: {},
        titles: ['Hades', 'Tunic', 'Portal', 'Journey', 'Limbo', 'Braid'],
      },
      {
        order: 'по названию по возрастанию',
        query: { sortBy: 'title', sortOrder: 'ASC' },
        titles: ['Braid', 'Hades', 'Journey', 'Limbo', 'Portal', 'Tunic'],
      },
      {
        order: 'по дате прохождения по возрастанию',
        query: { sortBy: 'completionDate', sortOrder: 'ASC' },
        titles: ['Braid', 'Limbo', 'Journey', 'Portal', 'Tunic', 'Hades'],
      },
      {
        order: 'по возрастанию оценки начиная с нуля',
        query: { sortBy: 'rating', limit: 4 },
        titles: ['Tunic', 'Portal', 'Journey', 'Hades'],
      },
      {
        order: 'по убыванию времени игры',
        query: { sortBy: 'playTimeHours', sortOrder: 'DESC' },
        titles: ['Portal', 'Braid', 'Hades', 'Tunic', 'Limbo', 'Journey'],
      },
    ])('сортирует игры $order', async ({ query, titles }) => {
      const games = await listGames(query);
      expect(games.map((game) => game.title)).toEqual(titles);
    });

    it('при limit=1 возвращает только первую игру после сортировки', async () => {
      const games = await listGames({
        sortBy: 'title',
        sortOrder: 'DESC',
        limit: 1,
      });
      expect(games.map((game) => game.title)).toEqual(['Tunic']);
    });

    it.each(['0', '-1', 'abc'])(
      'игнорирует недопустимый limit=%s',
      async (limit) => {
        expectCatalog(await listGames({ limit }));
      },
    );

    it('возвращает весь каталог при неизвестном поле сортировки', async () => {
      expectCatalog(await listGames({ sortBy: 'unknown' }));
    });
  });

  describe('GET /games/stats', () => {
    it.each(unauthorized)(
      'отказывает в чтении статистики $reason',
      (scenario) =>
        expectDenied(request(api.server).get('/games/stats'), scenario),
    );

    it.each(readers)(
      'возвращает для %s статистику прохождений с учётом нулевой оценки',
      async (role) => {
        await request(api.server)
          .get('/games/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: 6, thisMonth: 1, avgRating: 62.5 });
      },
    );
  });

  describe('GET /games/:id', () => {
    it.each(unauthorized)('отказывает в чтении игры $reason', (scenario) =>
      expectDenied(request(api.server).get(`/games/${hades.id}`), scenario),
    );

    it.each(readers)(
      'возвращает для %s карточку игры со связями',
      async (role) => {
        await readGame(hades.id, role).expect(200, gameBody(hades));
      },
    );

    it.each(missingGames)('возвращает 404 для ID %s', async (id) => {
      await readGame(id).expect(404, notFound(id));
    });
  });

  describe('POST /games', () => {
    async function createGame(pending: request.Test) {
      const response = await pending
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(201);
      return response.body as CreatedGame;
    }

    it.each(deniedWrites)('не создаёт игру $reason', async (scenario) => {
      await expectDenied(
        request(api.server).post('/games').send({ title: 'Inside' }),
        scenario,
      );
      expectCatalog(await listGames());
    });

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/games')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it('сохраняет введённые администратором данные игры и обе связи', async () => {
      const fields = {
        title: 'Transistor',
        completionDate: '2021-08-07',
        rating: 85,
        playTimeHours: 12.5,
        comment: 'Пройдено на ПК',
      };
      const created = await createGame(
        request(api.server)
          .post('/games')
          .send({
            ...fields,
            publisherIds: [publisher.id],
            developerIds: [developer.id],
          }),
      );
      try {
        expect(created.id).toMatch(uuid);
        expect(created.createdAt).toMatch(timestamp);
        expect(created.updatedAt).toMatch(timestamp);
        const saved = {
          ...fields,
          id: created.id,
          cover: null,
          publishers: [companyBody(publisher)],
          developers: [companyBody(developer)],
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        };
        expect(created).toEqual({
          ...saved,
          completionDate: '2021-08-07T00:00:00.000Z',
        });
        await readGame(created.id).expect(200, saved);
      } finally {
        await deleteGame(created.id).expect(200);
      }
    });

    it('при создании только с названием подставляет дату прохождения и пустые списки связей', async () => {
      const started = Date.now();
      const created = await createGame(
        request(api.server).post('/games').send({ title: 'Bastion' }),
      );
      try {
        expect(created.completionDate).toMatch(timestamp);
        expect(Date.parse(created.completionDate)).toBeGreaterThanOrEqual(
          started,
        );
        expect(Date.parse(created.completionDate)).toBeLessThanOrEqual(
          Date.now(),
        );
        await readGame(created.id).expect(200, {
          id: created.id,
          title: 'Bastion',
          completionDate: created.completionDate.slice(0, 10),
          rating: null,
          playTimeHours: null,
          comment: null,
          cover: null,
          publishers: [],
          developers: [],
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        });
      } finally {
        await deleteGame(created.id).expect(200);
      }
    });

    it('публикует переданную администратором обложку по адресу из карточки игры', async () => {
      const created = await createGame(
        request(api.server)
          .post('/games')
          .field('title', 'Pyre')
          .field('publisherIds', publisher.id)
          .field('developerIds', developer.id)
          .attach('cover', PNG_IMAGE, 'games-e2e.png'),
      );
      try {
        expect(created.cover).toMatch(/^\/uploads\/games\/\d+-games-e2e\.png$/);
        await readGame(created.id).expect(200, {
          id: created.id,
          title: 'Pyre',
          cover: created.cover,
          completionDate: created.completionDate.slice(0, 10),
          rating: null,
          playTimeHours: null,
          comment: null,
          publishers: [companyBody(publisher)],
          developers: [companyBody(developer)],
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        });
        const image = await request(api.server)
          .get(created.cover as string)
          .expect(200)
          .expect('Content-Type', 'image/png');
        expect(image.body).toEqual(PNG_IMAGE);
      } finally {
        await deleteGame(created.id).expect(200);
      }
    });

    it.each([
      ...invalidFields,
      {
        reason: 'отсутствие названия',
        fields: { title: undefined },
        error: invalid('title', 'title must be a string'),
      },
      {
        reason: 'название из пробелов',
        fields: { title: '   ' },
        error: invalid(
          'title',
          'Название обязательно',
          'Произошла ошибка при создании игры',
        ),
      },
    ])('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/games')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ title: 'Inside', ...fields })
        .expect(422, error);
      expectCatalog(await listGames());
    });

    it.each(missingRelations)(
      'не создаёт игру со ссылкой на $reason',
      async ({ fields, field, violation }) => {
        await request(api.server)
          .post('/games')
          .auth(actors.admin.token, { type: 'bearer' })
          .send({ title: 'Inside', ...fields() })
          .expect(
            422,
            invalid(field, violation, 'Произошла ошибка при создании игры'),
          );
        expectCatalog(await listGames());
      },
    );
  });

  describe('PUT /games/:id', () => {
    function update(game: Game, fields: object) {
      return request(api.server)
        .put(`/games/${game.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send(fields);
    }

    async function expectUpdated(
      game: Game,
      fields: object,
      changes: Partial<GameBody>,
    ) {
      try {
        const response = await update(game, fields).expect(200);
        const updated = response.body as GameBody;
        expect(updated).toMatchObject({ id: game.id, ...changes });
        expect(updated.updatedAt).toMatch(timestamp);
        await readGame(game.id).expect(200, {
          ...gameBody(game),
          ...changes,
          updatedAt: updated.updatedAt,
        });
      } finally {
        await api.db.getRepository(Game).save(game);
      }
    }

    it.each(deniedWrites)('не изменяет игру $reason', async (scenario) => {
      await expectDenied(
        request(api.server)
          .put(`/games/${unchanged.id}`)
          .send({ title: 'Новое название' }),
        scenario,
      );
      await readGame(unchanged.id).expect(200, gameBody(unchanged));
    });

    it('сохраняет частичное обновление администратора с нулевой оценкой и удалением комментария', async () => {
      const changes = { title: 'Portal 2', rating: 0, comment: null };
      await expectUpdated(toEdit, changes, changes);
    });

    it('заменяет издателя и разработчика по запросу администратора', async () => {
      await expectUpdated(
        toReplace,
        {
          publisherIds: [otherPublisher.id],
          developerIds: [otherDeveloper.id],
        },
        {
          publishers: [companyBody(otherPublisher)],
          developers: [companyBody(otherDeveloper)],
        },
      );
    });

    it('снимает связи при передаче пустых массивов', async () => {
      await expectUpdated(
        toClear,
        { publisherIds: [], developerIds: [] },
        { publishers: [], developers: [] },
      );
    });

    it.each([
      ...invalidFields,
      {
        reason: 'число в поле комментария',
        fields: { comment: 123 },
        error: invalid('comment', 'comment must be a string'),
      },
      {
        reason: 'название из пробелов',
        fields: { title: '   ' },
        error: invalid(
          'title',
          'Название не может быть пустым',
          'Произошла ошибка при обновлении игры',
        ),
      },
    ])('отклоняет $reason', async ({ fields, error }) => {
      await update(unchanged, { rating: 1, ...fields }).expect(422, error);
      await readGame(unchanged.id).expect(200, gameBody(unchanged));
    });

    it.each(missingRelations)(
      'сохраняет прежние данные при ссылке на $reason',
      async ({ fields, field, violation }) => {
        await update(unchanged, {
          title: 'Новое название',
          publisherIds: [],
          ...fields(),
        }).expect(
          422,
          invalid(field, violation, 'Произошла ошибка при обновлении игры'),
        );
        await readGame(unchanged.id).expect(200, gameBody(unchanged));
      },
    );

    it.each(missingGames)('возвращает 404 для ID %s', async (id) => {
      await request(api.server)
        .put(`/games/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ title: 'Новое название' })
        .expect(404, notFound(id));
    });
  });

  describe('DELETE /games/:id', () => {
    it.each(deniedWrites)(
      'оставляет игру в каталоге $reason',
      async (scenario) => {
        await expectDenied(
          request(api.server).delete(`/games/${unchanged.id}`),
          scenario,
        );
        await readGame(unchanged.id).expect(200, gameBody(unchanged));
      },
    );

    it('удаляет игру по запросу администратора и возвращает пустое тело', async () => {
      try {
        await deleteGame(toDelete.id).expect(200, '');
        await readGame(toDelete.id).expect(404, notFound(toDelete.id));
      } finally {
        await api.db.getRepository(Game).save(toDelete);
      }
    });

    it.each(missingGames)('возвращает 404 для ID %s', async (id) => {
      await deleteGame(id).expect(404, notFound(id));
    });
  });
});
