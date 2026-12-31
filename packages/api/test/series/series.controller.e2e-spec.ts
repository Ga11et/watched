import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Series } from '../../src/series/entities/series.entity';
import { UserSeries } from '../../src/user-lists/entities/user-series.entity';
import { User } from '../../src/users/entities/user.entity';
import { UserRole } from '../../src/users/users.constants';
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

const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const readers = ['guest', 'user', 'admin'] as const;
const missingSeries = [
  { reason: 'несуществующем UUID', id: MISSING_ID },
  { reason: 'неверном формате UUID', id: 'not-a-uuid' },
];

function notFound(id: string) {
  return {
    status: 404,
    message: `Сериал с ID ${id} не найден`,
    violations: {},
  };
}

const emptyFields = {
  genres: null,
  country: null,
  rating: null,
  comment: null,
  totalSeasons: null,
  watchedSeasons: null,
  watchedAt: null,
  poster: null,
};

function series(title: string, fields: Partial<Series> = {}): Series {
  return {
    id: randomUUID(),
    title,
    ...emptyFields,
    createdAt: new Date('2020-01-01T10:00:00Z'),
    updatedAt: new Date('2022-01-01T10:00:00Z'),
    ...fields,
  };
}

function seriesJson(item: Series) {
  return {
    ...item,
    rating: item.rating?.toFixed(2) ?? null,
    watchedAt: item.watchedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

type SeriesJson = ReturnType<typeof seriesJson>;
type SeriesMetadata = Pick<SeriesJson, 'id' | 'createdAt' | 'updatedAt'>;

function expectCreatedMetadata(body: unknown) {
  const { id, createdAt, updatedAt } = body as SeriesMetadata;
  expect(id).toMatch(uuid);
  expect(createdAt).toMatch(timestamp);
  expect(updatedAt).toMatch(timestamp);
  return { id, createdAt, updatedAt };
}

function fieldError(field: string, violation: string, message = violation) {
  return { status: 422, message, violations: { [field]: violation } };
}

const invalidFields = [
  {
    reason: 'жанры в виде массива',
    fields: { genres: ['Драма'] },
    error: fieldError('genres', 'genres must be a string'),
  },
  {
    reason: 'неверную дату просмотра',
    fields: { watchedAt: 'не дата' },
    error: fieldError(
      'watchedAt',
      'watchedAt must be a valid ISO 8601 date string',
    ),
  },
  {
    reason: 'переданный клиентом ID',
    fields: { id: MISSING_ID },
    error: fieldError('id', 'property id should not exist'),
  },
  {
    reason: 'неизвестное поле genre',
    fields: { genre: 'Драма' },
    error: fieldError('genre', 'property genre should not exist'),
  },
  {
    reason: 'нестроковые страну и комментарий',
    fields: { country: 123, comment: false },
    error: {
      status: 422,
      message: 'country must be a string',
      violations: {
        country: 'country must be a string',
        comment: 'comment must be a string',
      },
    },
  },
];

const tooManySeasons = { totalSeasons: 1, watchedSeasons: 2 };
const seasonsViolation =
  'Просмотренных сезонов не может быть больше общего количества';

describe('SeriesController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let inactiveToken: string;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const dark = series('Dark', {
    genres: 'Фантастика, драма',
    country: 'Германия',
    rating: 9.5,
    comment: 'Пересмотреть',
    totalSeasons: 3,
    watchedSeasons: 3,
    watchedAt: monthStart,
  });
  const fargo = series('Fargo', {
    country: 'США',
    rating: 0,
    totalSeasons: 5,
    watchedSeasons: 2,
    watchedAt: new Date(monthStart.getTime() - 1000),
    createdAt: new Date('2019-01-01T10:00:00Z'),
  });
  const arcane = series('Arcane', {
    country: 'Франция',
    totalSeasons: 2,
    watchedSeasons: 0,
    createdAt: new Date('2021-01-01T10:00:00Z'),
  });
  const editable = {
    ...dark,
    id: randomUUID(),
    title: 'Сериал для изменения',
    rating: 7,
  };
  const removable = series('Для удаления');
  const linked = series('В личном списке');
  const entryId = randomUUID();
  const catalog = [dark, fargo, arcane, editable, removable, linked];

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const inactive = await createActor(api, {
      username: 'former_admin',
      role: UserRole.ADMIN,
    });
    inactiveToken = inactive.token;
    await api.db.getRepository(User).update(inactive.id, { isActive: false });
    await api.db.getRepository(Series).insert(catalog);
    await api.db.getRepository(UserSeries).insert({
      id: entryId,
      userId: actors.user.id,
      seriesId: linked.id,
      rating: 83,
    });
  });

  afterAll(async () => {
    await api?.close();
  });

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
      reason: 'после деактивации администратора',
      token: () => inactiveToken,
      status: 401,
      message: 'User not found or inactive',
    },
  ];
  const deniedWrites = [
    ...unauthorized,
    ...(['guest', 'user'] as const).map((role) => ({
      reason: `для ${role.toUpperCase()}`,
      token: () => actors[role].token,
      status: 403,
      message: 'Admin access required',
    })),
  ];

  function expectDenied(
    pending: request.Test,
    denial: (typeof deniedWrites)[number],
  ) {
    const { status, message } = denial;
    const token = denial.token();
    if (token !== null) pending.auth(token, { type: 'bearer' });
    return pending.expect(status, { status, message, violations: {} });
  }

  function getSeries(id: string, role: keyof Actors = 'user') {
    return request(api.server)
      .get(`/series/${id}`)
      .auth(actors[role].token, { type: 'bearer' });
  }

  function postAsAdmin() {
    return request(api.server)
      .post('/series')
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function putAsAdmin(id: string) {
    return request(api.server)
      .put(`/series/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function deleteAsAdmin(id: string) {
    return request(api.server)
      .delete(`/series/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function getCatalog(
    role: keyof Actors,
    query: Record<string, string> = {},
  ) {
    const response = await request(api.server)
      .get('/series')
      .auth(actors[role].token, { type: 'bearer' })
      .query(query)
      .expect('Content-Type', /application\/json/)
      .expect(200);
    return response.body as SeriesJson[];
  }

  function expectCatalog(items: SeriesJson[]) {
    expect(items).toHaveLength(catalog.length);
    expect(items).toEqual(expect.arrayContaining(catalog.map(seriesJson)));
  }

  describe('GET /series', () => {
    it.each(unauthorized)('возвращает 401 $reason', async (denial) => {
      await expectDenied(request(api.server).get('/series'), denial);
    });

    it.each(readers)('возвращает весь каталог для %s', async (role) => {
      expectCatalog(await getCatalog(role));
    });

    it.each([
      { sortBy: 'title', sortOrder: 'ASC', expected: [arcane, dark, fargo] },
      { sortBy: 'title', sortOrder: 'DESC', expected: [fargo, dark, arcane] },
      { sortBy: 'rating', sortOrder: 'ASC', expected: [fargo, dark, arcane] },
      { sortBy: 'rating', sortOrder: 'DESC', expected: [dark, fargo, arcane] },
      { sortBy: 'country', sortOrder: 'DESC', expected: [arcane, fargo, dark] },
      {
        sortBy: 'totalSeasons',
        sortOrder: 'DESC',
        expected: [fargo, dark, arcane],
      },
      {
        sortBy: 'watchedSeasons',
        sortOrder: 'ASC',
        expected: [arcane, fargo, dark],
      },
      {
        sortBy: 'watchedAt',
        sortOrder: 'ASC',
        expected: [fargo, dark, arcane],
      },
      {
        sortBy: 'createdAt',
        sortOrder: 'DESC',
        expected: [arcane, dark, fargo],
      },
    ])(
      'сортирует по $sortBy в порядке $sortOrder',
      async ({ sortBy, sortOrder, expected }) => {
        const items = await getCatalog('guest', { sortBy, sortOrder });
        expectCatalog(items);
        // У трёх выбранных сериалов нет равных значений сортируемых полей.
        const ids = expected.map(({ id }) => id);
        expect(
          items.map(({ id }) => id).filter((id) => ids.includes(id)),
        ).toEqual(ids);
      },
    );

    it('игнорирует неподдерживаемые параметры поиска и ограничения выборки', async () => {
      expectCatalog(
        await getCatalog('user', { search: dark.title, limit: '1' }),
      );
    });

    it('возвращает все сериалы при неизвестном поле сортировки', async () => {
      expectCatalog(await getCatalog('user', { sortBy: 'genre' }));
    });
  });

  describe('GET /series/stats', () => {
    it.each(unauthorized)('возвращает 401 $reason', async (denial) => {
      await expectDenied(request(api.server).get('/series/stats'), denial);
    });

    it.each(readers)(
      'для %s считает просмотры с начала месяца и среднюю оценку с учётом нуля',
      async (role) => {
        await request(api.server)
          .get('/series/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, { total: 6, thisMonth: 2, avgRating: 5.5 });
      },
    );
  });

  describe('GET /series/:id', () => {
    it.each(unauthorized)('возвращает 401 $reason', async (denial) => {
      await expectDenied(request(api.server).get(`/series/${dark.id}`), denial);
    });

    it.each(readers)('возвращает карточку сериала для %s', async (role) => {
      await getSeries(dark.id, role).expect(200, seriesJson(dark));
    });

    it.each(
      readers.flatMap((role) =>
        missingSeries.map((item) => ({ ...item, role })),
      ),
    )('возвращает 404 для $role при $reason', async ({ id, role }) => {
      await getSeries(id, role).expect(404, notFound(id));
    });
  });

  describe('POST /series', () => {
    const title = 'Игра престолов';
    const createError = 'Произошла ошибка при создании сериала';

    afterEach(async () => {
      await api.db.getRepository(Series).delete({ title });
    });

    it.each(deniedWrites)(
      'отказывает в создании $reason с кодом $status',
      async (denial) => {
        await expectDenied(
          request(api.server).post('/series').send({ title }),
          denial,
        );
        expectCatalog(await getCatalog('admin'));
      },
    );

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/series')
        .auth(actors.guest.token, { type: 'bearer' })
        .send({})
        .expect(403, {
          status: 403,
          message: 'Admin access required',
          violations: {},
        });
    });

    it.each([
      { description: 'только с названием', fields: { title }, rating: null },
      {
        description: 'с оценкой и всеми просмотренными сезонами',
        fields: {
          title,
          genres: 'Фэнтези',
          country: 'США',
          rating: 9,
          comment: 'Просмотрено полностью',
          totalSeasons: 8,
          watchedSeasons: 8,
          watchedAt: '2021-03-05T07:30:00.000Z',
        },
        rating: '9.00',
      },
    ])(
      'сохраняет по запросу ADMIN сериал $description',
      async ({ fields, rating }) => {
        const response = await postAsAdmin().send(fields).expect(201);
        const metadata = expectCreatedMetadata(response.body);
        const created = { ...emptyFields, ...fields, ...metadata };
        expect(response.body).toEqual(created);
        await getSeries(metadata.id).expect(200, { ...created, rating });
      },
    );

    it('сохраняет постер из multipart и отдаёт его по публичному адресу', async () => {
      const response = await postAsAdmin()
        .field('title', title)
        .attach('poster', PNG_IMAGE, 'series-create.png')
        .expect(201);

      const { id, poster } = response.body as { id: string; poster: string };
      try {
        const metadata = expectCreatedMetadata(response.body);
        expect(poster).toMatch(/^\/uploads\/series\/[^/]+\.png$/);
        const created = { ...emptyFields, ...metadata, title, poster };
        expect(response.body).toEqual(created);
        await getSeries(id, 'guest').expect(200, created);
        const image = await request(api.server)
          .get(poster)
          .expect(200)
          .expect('Content-Type', 'image/png');
        expect(image.body).toEqual(PNG_IMAGE);
      } finally {
        await deleteAsAdmin(id).expect(200);
      }
    });

    it.each([
      ...invalidFields,
      {
        reason: 'отсутствие названия',
        fields: { title: undefined },
        error: fieldError('title', 'title must be a string'),
      },
      {
        reason: 'пустое название',
        fields: { title: '   ' },
        error: fieldError('title', 'Название обязательно', createError),
      },
      {
        reason: 'превышение числа сезонов',
        fields: tooManySeasons,
        error: fieldError('watchedSeasons', seasonsViolation, createError),
      },
    ])('отклоняет $reason при создании', async ({ fields, error }) => {
      await postAsAdmin()
        .send({ title, ...fields })
        .expect(422, error);
      expectCatalog(await getCatalog('admin'));
    });
  });

  describe('PUT /series/:id', () => {
    const updateError = 'Произошла ошибка при обновлении сериала';

    afterAll(async () => {
      await api.db.getRepository(Series).save({ ...editable });
    });

    it.each(deniedWrites)(
      'отказывает в изменении $reason с кодом $status',
      async (denial) => {
        await expectDenied(
          request(api.server)
            .put(`/series/${dark.id}`)
            .send({ title: 'Подмена' }),
          denial,
        );
        await getSeries(dark.id).expect(200, seriesJson(dark));
      },
    );

    it('сохраняет частичное изменение ADMIN с нулевой оценкой и очищенным комментарием', async () => {
      const changes = {
        title: 'Новое название',
        rating: 0,
        watchedSeasons: 0,
        comment: null,
      };
      const response = await putAsAdmin(editable.id).send(changes).expect(200);

      const { updatedAt } = response.body as SeriesMetadata;
      expect(updatedAt).toMatch(timestamp);
      expect(updatedAt).not.toBe(editable.updatedAt.toISOString());
      // Пропущенные поля в ответе PUT обнулены, но GET возвращает прежние значения.
      expect(response.body).toEqual({
        ...seriesJson(editable),
        ...changes,
        genres: null,
        country: null,
        totalSeasons: null,
        updatedAt,
      });
      await getSeries(editable.id).expect(200, {
        ...seriesJson(editable),
        ...changes,
        rating: '0.00',
        updatedAt,
      });
    });

    it('отклоняет строковый removePoster из multipart', async () => {
      await putAsAdmin(dark.id)
        .field('removePoster', 'true')
        .expect(
          422,
          fieldError('removePoster', 'removePoster must be a boolean value'),
        );
      await getSeries(dark.id).expect(200, seriesJson(dark));
    });

    it.each([
      ...invalidFields,
      {
        reason: 'пустое название',
        fields: { title: '   ' },
        error: fieldError(
          'title',
          'Название не может быть пустым',
          updateError,
        ),
      },
      {
        reason: 'значение null вместо названия',
        fields: { title: null },
        error: fieldError(
          'title',
          'Название не может быть пустым',
          updateError,
        ),
      },
      {
        reason: 'превышение числа сезонов',
        fields: tooManySeasons,
        error: fieldError('watchedSeasons', seasonsViolation, updateError),
      },
    ])('отклоняет $reason без изменения сериала', async ({ fields, error }) => {
      await putAsAdmin(dark.id)
        .send({ title: 'Новое название', ...fields })
        .expect(422, error);
      await getSeries(dark.id).expect(200, seriesJson(dark));
    });

    it.each(missingSeries)('возвращает 404 при $reason', async ({ id }) => {
      await putAsAdmin(id)
        .send({ title: 'Новое название' })
        .expect(404, notFound(id));
    });
  });

  describe('DELETE /series/:id', () => {
    afterAll(async () => {
      await api.db
        .getRepository(Series)
        .save([{ ...removable }, { ...linked }]);
    });

    it.each(deniedWrites)(
      'отказывает в удалении $reason с кодом $status',
      async (denial) => {
        await expectDenied(
          request(api.server).delete(`/series/${dark.id}`),
          denial,
        );
        await getSeries(dark.id).expect(200, seriesJson(dark));
      },
    );

    it('удаляет сериал по запросу ADMIN и возвращает 200 без тела', async () => {
      await deleteAsAdmin(removable.id).expect(200, '');
      await getSeries(removable.id).expect(404, notFound(removable.id));
    });

    it('удаляет сериал из каталога, сохраняя запись личного списка', async () => {
      await deleteAsAdmin(linked.id).expect(200, '');
      await getSeries(linked.id).expect(404, notFound(linked.id));

      const response = await request(api.server)
        .get('/user-series')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200);
      expect(response.body).toMatchObject([
        {
          id: entryId,
          userId: actors.user.id,
          seriesId: linked.id,
          rating: 83,
        },
      ]);
    });

    it.each(missingSeries)('возвращает 404 при $reason', async ({ id }) => {
      await deleteAsAdmin(id).expect(404, notFound(id));
    });
  });
});
