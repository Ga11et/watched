import request from 'supertest';
import { Developer } from '../../src/developers/entities/developer.entity';
import { Game } from '../../src/games/entities/game.entity';
import { User, UserRole } from '../../src/users/entities/user.entity';
import {
  createActor,
  createActors,
  expiredToken,
  MISSING_ID,
  PNG_IMAGE,
  startApi,
  type Actors,
  type TestApi,
} from '../support/api';

const readers = ['guest', 'user', 'admin'] as const;
const missingIds = [MISSING_ID, 'not-a-uuid'];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function developerBody(developer: Developer) {
  return {
    id: developer.id,
    fullName: developer.fullName,
    comment: developer.comment,
    photo: developer.photo,
    createdAt: developer.createdAt.toISOString(),
    updatedAt: developer.updatedAt.toISOString(),
  };
}

type DeveloperBody = ReturnType<typeof developerBody>;
type DeveloperWithPhoto = DeveloperBody & { photo: string };

function gameBody(game: Game) {
  return {
    id: game.id,
    title: game.title,
    completionDate: game.completionDate?.toISOString().slice(0, 10) ?? null,
    playTimeHours: game.playTimeHours,
    comment: game.comment,
    rating: game.rating,
    cover: game.cover,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

function notFound(id: string) {
  return {
    status: 404,
    message: `Разработчик с ID ${id} не найден`,
    violations: {},
  };
}

function invalid(field: string, violation: string, message = violation) {
  return { status: 422, message, violations: { [field]: violation } };
}

const invalidFields: Array<{
  reason: string;
  fields: Record<string, unknown>;
  error: ReturnType<typeof invalid>;
}> = [
  {
    reason: 'число вместо названия',
    fields: { fullName: 123 },
    error: invalid('fullName', 'fullName must be a string'),
  },
  {
    reason: 'массив вместо комментария',
    fields: { comment: [] },
    error: invalid('comment', 'comment must be a string'),
  },
  // Для неизвестных полей фильтр берёт первое слово сообщения валидатора.
  ...[
    { field: 'extra', value: true },
    { field: 'id', value: MISSING_ID },
    { field: 'games', value: [] },
    { field: 'photo', value: '/uploads/developers/client.png' },
  ].map(({ field, value }) => ({
    reason: `запись поля ${field} через JSON`,
    fields: { [field]: value },
    error: invalid('property', `property ${field} should not exist`),
  })),
];

describe('DevelopersController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveToken: string;
  let demotedToken: string;
  let catalog: DeveloperBody[];
  let aster: Developer;
  let zenith: Developer;
  let studios: Developer[];
  let game: Game;
  let toRename: Developer;
  let toClear: Developer;
  let linkedGame: Game;
  let toKeep: DeveloperWithPhoto;
  let toRemove: DeveloperWithPhoto;
  let toDelete: Developer;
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
    {
      reason: 'после отзыва прав администратора при действующем токене',
      token: () => demotedToken,
      status: 403,
      message: 'Admin access required',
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

  function readDeveloper(id: string, role: keyof Actors = 'guest') {
    return request(api.server)
      .get(`/developers/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  function list(role: keyof Actors = 'guest') {
    return request(api.server)
      .get('/developers')
      .auth(actors[role].token, { type: 'bearer' });
  }

  function deleteDeveloper(id: string) {
    return request(api.server)
      .delete(`/developers/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function expectDevelopers(
    pending: request.Test,
    expected: DeveloperBody[],
  ) {
    const response = await pending.expect(200);
    expect(response.body).toHaveLength(expected.length);
    expect(response.body).toEqual(expect.arrayContaining(expected));
  }

  function expectAster(role: keyof Actors = 'guest') {
    return readDeveloper(aster.id, role).expect(200, {
      ...developerBody(aster),
      games: [gameBody(game)],
    });
  }

  async function restoreDeveloper(developer: Developer | DeveloperBody) {
    const { id, fullName, comment, updatedAt } = developer;
    await api.db
      .getRepository(Developer)
      .update(id, { fullName, comment, updatedAt: new Date(updatedAt) });
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const inactive = await createActor(api, {
      username: 'inactive',
      role: UserRole.ADMIN,
    });
    inactiveToken = inactive.token;
    await api.db.getRepository(User).update(inactive.id, { isActive: false });
    const demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });
    demotedToken = demoted.token;
    await api.db
      .getRepository(User)
      .update(demoted.id, { role: UserRole.USER });

    const developers = api.db.getRepository(Developer);
    const fixtures = await developers.save(
      developers.create([
        {
          fullName: 'Aster Works',
          comment: 'Независимая студия',
          createdAt: new Date('2021-01-01'),
        },
        {
          fullName: 'Zenith Works',
          createdAt: new Date('2020-01-01'),
        },
        {
          fullName: 'North',
          comment: 'Первый офис',
          createdAt: new Date('2023-01-01'),
        },
        {
          fullName: 'South',
          comment: 'Второй офис',
          createdAt: new Date('2023-02-01'),
        },
        { fullName: 'Twin Peaks', createdAt: new Date('2023-03-01') },
        ...Array.from({ length: 11 }, (_, i) => ({
          fullName: `Dynamo Studio ${String(i + 1).padStart(2, '0')}`,
          comment: 'Партнёр Aster Works',
          createdAt: new Date(Date.UTC(2022, 0, i + 1)),
        })),
      ]),
    );
    [aster, zenith, toRename, toClear, toDelete, ...studios] = fixtures;

    toKeep = await createWithPhoto('Kite', 'developers-keep.png');
    toRemove = await createWithPhoto('Indigo', 'developers-remove.png');
    catalog = [...fixtures.map(developerBody), toKeep, toRemove];

    const games = api.db.getRepository(Game);
    game = await games.save(
      games.create({
        title: 'The Observatory',
        rating: 85,
        playTimeHours: 7.5,
        completionDate: new Date('2024-06-20'),
        developers: [aster],
      }),
    );
    await games.save({ title: 'Other Game', developers: [zenith] });
    linkedGame = await games.save({
      title: 'Expedition',
      developers: [toRename],
    });
    sharedGame = await games.save({
      title: 'Summit',
      developers: [toDelete, zenith],
    });
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /developers', () => {
    it.each(unauthorized)('отказывает в чтении списка $reason', (scenario) =>
      expectDenied(request(api.server).get('/developers'), scenario),
    );

    it.each(readers)(
      'возвращает для %s всех разработчиков без вложенных игр',
      (role) => expectDevelopers(list(role), catalog),
    );

    it.each([
      {
        order: 'по умолчанию',
        query: { limit: 1 },
        names: ['Aster Works'],
      },
      {
        order: 'по названию по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        names: ['Aster Works', 'Dynamo Studio 01'],
      },
      {
        order: 'по названию в обратном порядке',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        names: ['Zenith Works', 'Twin Peaks'],
      },
      {
        order: 'по дате создания от старых к новым',
        query: { sortBy: 'createdAt', limit: 2 },
        names: ['Zenith Works', 'Aster Works'],
      },
    ])('применяет limit после сортировки $order', async ({ query, names }) => {
      const response = await list().query(query).expect(200);
      const developers = response.body as DeveloperBody[];
      expect(developers.map(({ fullName }) => fullName)).toEqual(names);
    });

    it('возвращает две самые новые студии при сортировке по убыванию даты создания', () =>
      expectDevelopers(
        list().query({ sortBy: 'createdAt', sortOrder: 'DESC', limit: 2 }),
        [toKeep, toRemove],
      ));

    it.each(['0', '-1', 'abc'])(
      'игнорирует недопустимое ограничение limit=%s',
      (limit) => expectDevelopers(list().query({ limit }), catalog),
    );

    it('возвращает весь список при неизвестном поле сортировки', () =>
      expectDevelopers(list().query({ sortBy: 'invalid' }), catalog));

    it('при неверном направлении сортировки возвращает 500 без внутренних подробностей', () =>
      list().query({ sortBy: 'fullName', sortOrder: 'invalid' }).expect(500, {
        status: 500,
        message: 'Internal server error',
        violations: {},
      }));
  });

  describe('GET /developers/stats', () => {
    it.each(unauthorized)(
      'отказывает в чтении статистики $reason',
      (scenario) =>
        expectDenied(request(api.server).get('/developers/stats'), scenario),
    );

    it.each(readers)(
      'возвращает для %s число разработчиков, включая студии без игр',
      (role) =>
        request(api.server)
          .get('/developers/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: catalog.length }),
    );
  });

  describe('GET /developers/search', () => {
    function search(q: string) {
      return request(api.server).get('/developers/search').query({ q });
    }

    it.each(unauthorized)('отказывает в поиске $reason', (scenario) =>
      expectDenied(search('works'), scenario),
    );

    it.each(readers)(
      'находит для %s подстроку без учёта регистра только в названии',
      (role) =>
        expectDevelopers(
          search('wOrK').auth(actors[role].token, { type: 'bearer' }),
          [aster, zenith].map(developerBody),
        ),
    );

    it('ограничивает результат первыми десятью названиями по алфавиту', () =>
      expectDevelopers(
        search('dynamo').auth(actors.guest.token, { type: 'bearer' }),
        studios.slice(0, 10).map(developerBody),
      ));

    it('возвращает первые десять студий по алфавиту при пустом q', () =>
      expectDevelopers(
        search('').auth(actors.user.token, { type: 'bearer' }),
        [aster, ...studios.slice(0, 9)].map(developerBody),
      ));

    it('возвращает пустой массив при пропуске q в подготовленном каталоге', () =>
      request(api.server)
        .get('/developers/search')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, []));

    it('возвращает пустой массив, если совпадений нет', () =>
      search('unknown')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, []));
  });

  describe('GET /developers/:id', () => {
    it.each(unauthorized)('отказывает в чтении карточки $reason', (scenario) =>
      expectDenied(
        request(api.server).get(`/developers/${aster.id}`),
        scenario,
      ),
    );

    it.each(readers)(
      'возвращает для %s карточку только с играми этого разработчика',
      (role) => expectAster(role),
    );

    it('возвращает пустой массив игр для разработчика без связей', () =>
      readDeveloper(studios[0].id).expect(200, {
        ...developerBody(studios[0]),
        games: [],
      }));

    it.each(missingIds)('возвращает 404 для ID %s', (id) =>
      readDeveloper(id).expect(404, notFound(id)),
    );
  });

  async function createWithPhoto(fullName: string, fileName: string) {
    const response = await request(api.server)
      .post('/developers')
      .auth(actors.admin.token, { type: 'bearer' })
      .field('fullName', fullName)
      .attach('photo', PNG_IMAGE, fileName)
      .expect(201);
    return response.body as DeveloperWithPhoto;
  }

  async function expectPng(path: string) {
    const image = await request(api.server)
      .get(path)
      .expect(200)
      .expect('Content-Type', 'image/png');
    expect(image.body).toEqual(PNG_IMAGE);
  }

  describe('POST /developers', () => {
    it.each(deniedWrites)(
      'не создаёт разработчика $reason',
      async (scenario) => {
        await expectDenied(
          request(api.server)
            .post('/developers')
            .send({ fullName: 'Larian Studios' }),
          scenario,
        );
        await expectDevelopers(list(), catalog);
      },
    );

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/developers')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
      await expectDevelopers(list(), catalog);
    });

    it.each([
      {
        description: 'с комментарием',
        fields: { fullName: 'Larian Studios', comment: 'Бельгия' },
      },
      { description: 'только с названием', fields: { fullName: 'Remedy' } },
    ])(
      'сохраняет созданного администратором разработчика $description',
      async ({ fields }) => {
        const response = await request(api.server)
          .post('/developers')
          .auth(actors.admin.token, { type: 'bearer' })
          .send(fields)
          .expect(201);
        const created = response.body as DeveloperBody;
        try {
          expect(created.id).toMatch(uuid);
          expect(created.createdAt).toMatch(timestamp);
          expect(created.updatedAt).toMatch(timestamp);
          expect(created).toEqual({
            id: created.id,
            comment: null,
            photo: null,
            ...fields,
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
          });
          await readDeveloper(created.id).expect(200, {
            ...created,
            games: [],
          });
        } finally {
          await deleteDeveloper(created.id).expect(200);
        }
      },
    );

    it('публикует загруженный логотип без авторизации по адресу из карточки', async () => {
      const created = await createWithPhoto(
        'Supergiant Games',
        'developers-create.png',
      );
      try {
        expect(created.photo).toMatch(
          /^\/uploads\/developers\/\d+-developers-create\.png$/,
        );
        await readDeveloper(created.id).expect(200, {
          ...created,
          fullName: 'Supergiant Games',
          comment: null,
          games: [],
        });
        await expectPng(created.photo);
      } finally {
        await deleteDeveloper(created.id).expect(200);
      }
    });

    it('отклоняет загрузку логотипа в поле logo вместо photo', async () => {
      await request(api.server)
        .post('/developers')
        .auth(actors.admin.token, { type: 'bearer' })
        .field('fullName', 'Supergiant Games')
        .attach('logo', PNG_IMAGE, 'developers-invalid.png')
        .expect(400, {
          status: 400,
          message: 'Unexpected field - logo',
          violations: {},
        });
      await expectDevelopers(list(), catalog);
    });

    it.each([
      ...invalidFields,
      {
        reason: 'отсутствие названия',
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
          'Название разработчика обязательно',
          'Произошла ошибка при создании разработчика',
        ),
      },
    ])('отклоняет $reason', async ({ fields, error }) => {
      await request(api.server)
        .post('/developers')
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ fullName: 'Larian Studios', ...fields })
        .expect(422, error);
      await expectDevelopers(list(), catalog);
    });
  });

  describe('PUT /developers/:id', () => {
    function update(id: string) {
      return request(api.server)
        .put(`/developers/${id}`)
        .auth(actors.admin.token, { type: 'bearer' });
    }

    function updatedTimestamp(response: request.Response) {
      const { updatedAt } = response.body as Pick<DeveloperBody, 'updatedAt'>;
      expect(updatedAt).toMatch(timestamp);
      return updatedAt;
    }

    it.each(deniedWrites)('не изменяет карточку $reason', async (scenario) => {
      await expectDenied(
        request(api.server)
          .put(`/developers/${aster.id}`)
          .send({ fullName: 'Новое название' }),
        scenario,
      );
      await expectAster();
    });

    it('при переименовании администратором сохраняет комментарий и связь с игрой', async () => {
      const fullName = 'North Star';
      try {
        const response = await update(toRename.id)
          .send({ fullName })
          .expect(200);
        const saved = {
          ...developerBody(toRename),
          fullName,
          updatedAt: updatedTimestamp(response),
          games: [gameBody(linkedGame)],
        };
        // PUT возвращает null для пропущенного комментария, GET — сохранённое значение.
        expect(response.body).toEqual({ ...saved, comment: null });
        await readDeveloper(toRename.id).expect(200, saved);
      } finally {
        await restoreDeveloper(toRename);
      }
    });

    it('очищает комментарий по null, сохраняя название', async () => {
      try {
        const response = await update(toClear.id)
          .send({ comment: null })
          .expect(200);
        const { fullName, ...rest } = developerBody(toClear);
        const updated = {
          ...rest,
          comment: null,
          updatedAt: updatedTimestamp(response),
          games: [],
        };
        expect(response.body).toEqual(updated);
        await readDeveloper(toClear.id).expect(200, { ...updated, fullName });
      } finally {
        await restoreDeveloper(toClear);
      }
    });

    async function expectPhotoUpdate(
      developer: DeveloperWithPhoto,
      removePhoto: boolean,
      photo: string | null,
    ) {
      const response = await update(developer.id)
        .field('removePhoto', String(removePhoto))
        .expect(200);
      const { fullName, ...rest } = developer;
      const updated = {
        ...rest,
        photo,
        updatedAt: updatedTimestamp(response),
        games: [],
      };
      expect(response.body).toEqual({ ...updated, removePhoto });
      await readDeveloper(developer.id).expect(200, { ...updated, fullName });
    }

    it('оставляет логотип доступным при removePhoto=false в форме', async () => {
      try {
        await expectPhotoUpdate(toKeep, false, toKeep.photo);
        await expectPng(toKeep.photo);
      } finally {
        await restoreDeveloper(toKeep);
      }
    });

    it('убирает логотип из карточки и прекращает его раздачу при removePhoto=true', async () => {
      await expectPng(toRemove.photo);
      try {
        await expectPhotoUpdate(toRemove, true, null);
        await request(api.server).get(toRemove.photo).expect(404);
      } finally {
        // Повторная загрузка восстанавливает изображение по новому адресу в каталоге.
        const restored = await update(toRemove.id)
          .attach('photo', PNG_IMAGE, 'developers-restore.png')
          .expect(200);
        toRemove.photo = (
          restored.body as Pick<DeveloperWithPhoto, 'photo'>
        ).photo;
        await restoreDeveloper(toRemove);
      }
    });

    it.each([
      ...invalidFields,
      ...['   ', null].map((fullName) => ({
        reason:
          fullName === null ? 'null вместо названия' : 'название из пробелов',
        fields: { fullName },
        error: invalid(
          'fullName',
          'Название разработчика не может быть пустым',
          'Произошла ошибка при обновлении разработчика',
        ),
      })),
    ])(
      'отклоняет $reason и сохраняет прежнюю карточку',
      async ({ fields, error }) => {
        await update(aster.id)
          .send({ comment: 'Новый комментарий', ...fields })
          .expect(422, error);
        await expectAster();
      },
    );

    it.each(missingIds)('возвращает 404 для ID %s', (id) =>
      update(id).send({ fullName: 'Новое название' }).expect(404, notFound(id)),
    );
  });

  describe('DELETE /developers/:id', () => {
    it.each(deniedWrites)('не удаляет карточку $reason', async (scenario) => {
      await expectDenied(
        request(api.server).delete(`/developers/${aster.id}`),
        scenario,
      );
      await expectAster();
    });

    it('при удалении одной студии администратором снимает связи игры с обеими студиями', async () => {
      const readGame = () =>
        request(api.server)
          .get(`/games/${sharedGame.id}`)
          .auth(actors.guest.token, { type: 'bearer' });
      const before = await readGame().expect(200);
      const { developers } = before.body as { developers: DeveloperBody[] };
      expect(developers).toHaveLength(2);
      expect(developers).toEqual(
        expect.arrayContaining([toDelete, zenith].map(developerBody)),
      );
      try {
        await deleteDeveloper(toDelete.id).expect(200, '');
        await readDeveloper(toDelete.id).expect(404, notFound(toDelete.id));
        await readGame().expect(200, {
          ...gameBody(sharedGame),
          developers: [],
          publishers: [],
        });
      } finally {
        await api.db.getRepository(Developer).save(toDelete);
        await api.db.getRepository(Game).save(sharedGame);
      }
    });

    it.each(missingIds)('возвращает 404 для ID %s', (id) =>
      deleteDeveloper(id).expect(404, notFound(id)),
    );
  });
});
