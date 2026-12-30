import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Director } from '../../src/directors/entities/director.entity';
import { Movie } from '../../src/movies/entities/movie.entity';
import {
  type Actors,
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

const uuid: unknown = expect.stringMatching(
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
);
const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);

function director(
  fullName: string,
  year = 2020,
  comment: string | null = null,
): DirectorBody {
  const date = `${year}-01-01T00:00:00.000Z`;
  return {
    id: randomUUID(),
    fullName,
    comment,
    photo: null,
    createdAt: date,
    updatedAt: date,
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
  ];
  const forbidden = {
    status: 403,
    message: 'Admin access required',
    violations: {},
  };
  const rejectedWrites = [
    ...rejectedSessions,
    ...(['guest', 'user'] as const).map((role) => ({
      reason: `для роли ${role}`,
      authorize: (test: request.Test) =>
        test.auth(actors[role].token, { type: 'bearer' }),
      error: forbidden,
    })),
  ].map((row, index) => ({
    ...row,
    forUpdate: director(`Forbidden update ${index}`),
    forDelete: director(`Forbidden delete ${index}`),
  }));
  const missingIds = [MISSING_ID, 'not-a-uuid'];

  const agnes = director('Agnes Varda', 2019);
  const joel = director('Joel Coen', 2022, 'Братья Коэн');
  const ethan = director('Ethan Coen', 2018);
  const wong = director('Wong Kar-wai', 2021);
  const removable = director('George Lucas');
  const linked = director('Greta Gerwig');
  const soloId = randomUUID();
  const sharedId = randomUUID();
  const forRemoval = director('Hirokazu Koreeda');
  const forReplacement = director('Hayao Miyazaki');
  const forRetention = director('Gus Van Sant');
  const forInvalidFlag = director('Ida Lupino');
  const portraits = [
    forRemoval,
    forReplacement,
    forRetention,
    forInvalidFlag,
    removable,
  ];

  const invalidFields = [
    {
      reason: 'число вместо имени',
      fields: { fullName: 42 },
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
      reason: 'идентификатор в теле',
      fields: { id: MISSING_ID },
      error: validation('property', 'property id should not exist'),
    },
    {
      reason: 'путь к фото в JSON',
      fields: { photo: '/uploads/directors/other.png' },
      error: validation('property', 'property photo should not exist'),
    },
    {
      reason: 'обратную связь с фильмами в теле',
      fields: { moviesManyToMany: [{ id: sharedId }] },
      error: validation(
        'property',
        'property moviesManyToMany should not exist',
      ),
    },
  ];

  const invalidUpdates = [
    ...invalidFields,
    ...['', '   ', null].map((fullName) => ({
      reason: `имя ${JSON.stringify(fullName)}`,
      fields: { fullName },
      error: {
        status: 422,
        message: 'Произошла ошибка при обновлении режиссёра',
        violations: { fullName: 'ФИО не может быть пустым' },
      },
    })),
  ].map((row) => ({
    ...row,
    original: director(`Invalid update ${row.reason}`),
  }));
  const updates = [
    {
      result: 'меняет имя и комментарий',
      original: director('F. Coppola', 2020, 'Прежний комментарий'),
      fields: {
        fullName: 'Francis Ford Coppola',
        comment: 'Новый комментарий',
      },
    },
    {
      result: 'сохраняет пропущенный комментарий',
      original: director('F. Lang', 2020, 'Сценарист'),
      fields: { fullName: 'Fritz Lang' },
    },
    {
      result: 'очищает комментарий по null и сохраняет имя',
      original: director('Ingmar Bergman', 2020, 'Удалить'),
      fields: { comment: null },
    },
  ];

  // Для сортировок только крайние имена и даты должны быть уникальными.
  const catalog = [
    agnes,
    joel,
    ethan,
    wong,
    linked,
    ...portraits,
    ...rejectedWrites.flatMap(({ forUpdate, forDelete }) => [
      forUpdate,
      forDelete,
    ]),
    ...invalidUpdates.map(({ original }) => original),
    ...updates.map(({ original }) => original),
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
    ]);
  }

  function put(id: string) {
    return request(api.server)
      .put(`/directors/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function expectPhotoPath(path: string | null): asserts path is string {
    expect(path).toMatch(/^\/uploads\/directors\/[^/]+\.png$/);
  }

  async function uploadPortrait(item: DirectorBody) {
    const response = await put(item.id)
      .field('fullName', item.fullName)
      .attach('photo', PNG_IMAGE, `${randomUUID()}.png`)
      .expect(200);
    const { photo } = response.body as Pick<DirectorBody, 'photo'>;
    expectPhotoPath(photo);
    // При восстановлении после удаления или замены сервер выдаёт новый адрес.
    item.photo = photo;
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    await saveDirectors(...catalog);
    await saveMovies();
    for (const item of portraits) await uploadPortrait(item);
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

  function expectCatalog(body: unknown) {
    expect(body).toHaveLength(catalog.length);
    expect(body).toEqual(expect.arrayContaining(catalog));
  }

  async function expectPhoto(path: string | null) {
    expectPhotoPath(path);
    await request(api.server)
      .get(path)
      .expect('Content-Type', 'image/png')
      .expect(200, PNG_IMAGE);
    return path;
  }

  describe('GET /directors', () => {
    checkReadAccess('/directors');

    it.each(readers)('возвращает весь справочник для роли %s', async (role) => {
      const response = await get('/directors', role).expect(200);
      expectCatalog(response.body);
    });

    it.each([
      {
        order: 'по умолчанию от новых к старым',
        query: { limit: 1 },
        expected: [joel],
      },
      {
        order: 'по имени по возрастанию',
        query: { sortBy: 'fullName', sortOrder: 'ASC', limit: 2 },
        expected: [agnes, ethan],
      },
      {
        order: 'по имени по убыванию',
        query: { sortBy: 'fullName', sortOrder: 'DESC', limit: 2 },
        expected: [wong, joel],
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
      'применяет лимит после сортировки $order',
      async ({ query, expected }) => {
        await get('/directors', 'guest').query(query).expect(200, expected);
      },
    );

    it.each([
      { limit: '0' },
      { limit: '-1' },
      { limit: 'abc' },
      { sortBy: 'comment' },
    ])(
      'возвращает весь справочник при неподдерживаемом параметре %j',
      async (query) => {
        const response = await get('/directors').query(query).expect(200);
        expectCatalog(response.body);
      },
    );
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

  describe('GET /directors/:id', () => {
    checkReadAccess(`/directors/${joel.id}`);

    it.each(readers)(
      'возвращает карточку без обратных ссылок на фильмы для роли %s',
      async (role) => {
        await get(`/directors/${joel.id}`, role).expect(200, joel);
      },
    );

    it.each(missingIds)(
      'сообщает об отсутствии режиссёра с ID %s',
      async (id) => {
        await get(`/directors/${id}`, 'guest').expect(404, notFound(id));
      },
    );
  });

  describe('POST /directors', () => {
    const fullName = 'Кристофер Нолан';
    const comment = 'Режиссёр и сценарист';
    const post = () =>
      request(api.server)
        .post('/directors')
        .auth(actors.admin.token, { type: 'bearer' });

    afterEach(async () => {
      await api.db.getRepository(Director).delete({ fullName });
    });

    it.each(rejectedWrites)(
      'не создаёт режиссёра $reason',
      async ({ authorize, error }) => {
        await authorize(request(api.server).post('/directors'))
          .send({ fullName })
          .expect(error.status, error);
        const response = await get('/directors').expect(200);
        expectCatalog(response.body);
      },
    );

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/directors')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, forbidden);
    });

    it('сохраняет созданного администратором режиссёра с комментарием', async () => {
      const response = await post().send({ fullName, comment }).expect(201);
      const created = response.body as DirectorBody;
      expect(created).toStrictEqual({
        id: uuid,
        fullName,
        comment,
        photo: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await get(`/directors/${created.id}`).expect(200, created);
    });

    it('отдаёт загруженное администратором фото без токена по адресу из карточки', async () => {
      const response = await post()
        .field('fullName', fullName)
        .attach('photo', PNG_IMAGE, 'director.png')
        .expect(201);
      const created = response.body as DirectorBody;
      expect(created).toStrictEqual({
        id: uuid,
        fullName,
        comment: null,
        photo: created.photo,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      await get(`/directors/${created.id}`).expect(200, created);
      await expectPhoto(created.photo);
    });

    it.each(invalidFields)('отклоняет $reason', async ({ fields, error }) => {
      await post()
        .send({ fullName, ...fields })
        .expect(422, error);
    });

    it.each([{}, { fullName: null }])(
      'требует строковое имя для тела %j',
      async (body) => {
        await post()
          .send(body)
          .expect(422, validation('fullName', 'fullName must be a string'));
      },
    );

    it.each(['', '   '])('отклоняет пустое имя %j', async (fullName) => {
      await post()
        .send({ fullName })
        .expect(422, {
          status: 422,
          message: 'Произошла ошибка при создании режиссёра',
          violations: { fullName: 'ФИО обязательно' },
        });
    });
  });

  describe('PUT /directors/:id', () => {
    it.each(rejectedWrites)(
      'не изменяет карточку $reason',
      async ({ authorize, error, forUpdate: original }) => {
        await authorize(request(api.server).put(`/directors/${original.id}`))
          .send({ fullName: 'Подмена' })
          .expect(error.status, error);
        await get(`/directors/${original.id}`).expect(200, original);
      },
    );

    it.each(updates)(
      'по запросу администратора $result',
      async ({ original, fields }) => {
        const { id, photo, createdAt, updatedAt } = original;
        try {
          // PUT опускает пропущенное имя и возвращает null для пропущенного
          // комментария. В сохранённой карточке оба поля остаются прежними.
          await put(id)
            .send(fields)
            .expect(200, {
              id,
              photo,
              comment: null,
              ...fields,
              createdAt,
              updatedAt,
            });
          await get(`/directors/${id}`).expect(200, { ...original, ...fields });
        } finally {
          await saveDirectors(original);
        }
      },
    );

    it('удаляет фотографию по флагу removePhoto в JSON', async () => {
      const { id, fullName } = forRemoval;
      const photo = await expectPhoto(forRemoval.photo);
      const expected = { ...forRemoval, photo: null };
      try {
        await put(id)
          .send({ fullName, removePhoto: true })
          .expect(200, { ...expected, removePhoto: true });
        await get(`/directors/${id}`).expect(200, expected);
        await request(api.server).get(photo).expect(404);
      } finally {
        await uploadPortrait(forRemoval);
      }
    });

    it('сохраняет фотографию при removePhoto=false', async () => {
      const { id, fullName, photo, createdAt, updatedAt } = forRetention;
      // Без изменения полей в ответе PUT нет ключа comment.
      await put(id).send({ fullName, removePhoto: false }).expect(200, {
        id,
        fullName,
        photo,
        createdAt,
        updatedAt,
        removePhoto: false,
      });
      await get(`/directors/${id}`).expect(200, forRetention);
      await expectPhoto(photo);
    });

    it('заменяет фотографию и прекращает отдавать прежний файл', async () => {
      const { id, fullName } = forReplacement;
      const previous = await expectPhoto(forReplacement.photo);
      try {
        const response = await put(id)
          .field('fullName', fullName)
          .attach('photo', PNG_IMAGE, 'replacement.png')
          .expect(200);
        const updated = response.body as DirectorBody;
        expect(updated).toStrictEqual({
          ...forReplacement,
          photo: updated.photo,
        });
        expect(updated.photo).not.toBe(previous);
        await get(`/directors/${id}`).expect(200, updated);
        await expectPhoto(updated.photo);
        await request(api.server).get(previous).expect(404);
      } finally {
        await uploadPortrait(forReplacement);
      }
    });

    it('отклоняет строковый removePhoto из multipart и сохраняет фото', async () => {
      const { id, photo } = forInvalidFlag;
      await put(id)
        .field('fullName', 'Подмена')
        .field('removePhoto', 'true')
        .expect(
          422,
          validation('removePhoto', 'removePhoto must be a boolean value'),
        );
      await get(`/directors/${id}`).expect(200, forInvalidFlag);
      await expectPhoto(photo);
    });

    it.each(invalidUpdates)(
      'отклоняет $reason без изменения карточки',
      async ({ fields, error, original }) => {
        await put(original.id)
          .send({ comment: 'Подмена', ...fields })
          .expect(422, error);
        await get(`/directors/${original.id}`).expect(200, original);
      },
    );

    it.each(missingIds)(
      'сообщает об отсутствии режиссёра с ID %s',
      async (id) => {
        await put(id).send({ fullName: 'Новое имя' }).expect(404, notFound(id));
      },
    );
  });

  describe('DELETE /directors/:id', () => {
    it.each(rejectedWrites)(
      'не удаляет режиссёра $reason',
      async ({ authorize, error, forDelete: original }) => {
        await authorize(
          request(api.server).delete(`/directors/${original.id}`),
        ).expect(error.status, error);
        await get(`/directors/${original.id}`).expect(200, original);
      },
    );

    async function remove(id: string) {
      await request(api.server)
        .delete(`/directors/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(200, '');
      await get(`/directors/${id}`).expect(404, notFound(id));
    }

    it('по запросу администратора удаляет карточку вместе с фотографией', async () => {
      const photo = await expectPhoto(removable.photo);
      try {
        await remove(removable.id);
        await request(api.server).get(photo).expect(404);
      } finally {
        await saveDirectors({ ...removable, photo: null });
        await uploadPortrait(removable);
      }
    });

    it('убирает режиссёра из всех фильмов, сохраняя фильмы и второго режиссёра', async () => {
      const solo = await get(`/movies/${soloId}`).expect(200);
      const shared = await get(`/movies/${sharedId}`).expect(200);
      expect(solo.body).toHaveProperty('directors', [linked]);
      expect(shared.body).toHaveProperty(
        'directors',
        expect.arrayContaining([linked, joel]),
      );

      try {
        await remove(linked.id);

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
