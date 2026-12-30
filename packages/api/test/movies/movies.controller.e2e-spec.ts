import request from 'supertest';
import { Director } from '../../src/directors/entities/director.entity';
import { Movie } from '../../src/movies/entities/movie.entity';
import { UserMovie } from '../../src/user-lists/entities/user-movie.entity';
import {
  type Actors,
  createActors,
  expiredToken,
  MISSING_ID,
  PNG_IMAGE,
  startApi,
  type TestApi,
} from '../support/api';

const readers = [
  { role: 'guest', name: 'гость' },
  { role: 'user', name: 'пользователь' },
  { role: 'admin', name: 'администратор' },
] as const;

const missingMovies = [
  { id: MISSING_ID, reason: 'несуществующем фильме' },
  { id: 'not-a-uuid', reason: 'неверном формате UUID' },
];

function movieNotFound(id: string) {
  return { status: 404, message: `Фильм с ID ${id} не найден`, violations: {} };
}

function violation(field: string, message: string, detail = message) {
  return { status: 422, message, violations: { [field]: detail } };
}

function byId(a: { id: string }, b: { id: string }) {
  return a.id.localeCompare(b.id);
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

function movieBody(movie: Movie) {
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    poster: movie.poster,
    directors: (movie.directors ?? []).map(directorBody).sort(byId),
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}

type MovieBody = ReturnType<typeof movieBody>;

function sortedDirectors(movie: MovieBody) {
  return { ...movie, directors: movie.directors.toSorted(byId) };
}

describe('MoviesController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let joel: Director;
  let ethan: Director;
  let lana: Director;
  let fargo: MovieBody;
  let noCountry: MovieBody;
  let macbeth: MovieBody;
  let catalogIds: string[];
  let protectedMovie: MovieBody;
  let toReassign: MovieBody;
  let toUnlink: MovieBody;
  let toDelete: Movie;
  let keepPoster: MovieBody;
  let removePoster: MovieBody;
  let replacePoster: MovieBody;

  const noSession = [
    {
      reason: 'без токена',
      token: () => undefined,
      status: 401,
      message: 'Authorization token required',
    },
    {
      reason: 'с неверным токеном',
      token: () => 'invalid-token',
      status: 401,
      message: 'Invalid token',
    },
    {
      reason: 'с истёкшим токеном',
      token: () => expiredToken(actors.admin),
      status: 401,
      message: 'Token expired',
    },
  ];
  const deniedWrites = [
    ...noSession,
    {
      reason: 'для пользователя',
      token: () => actors.user.token,
      status: 403,
      message: 'Admin access required',
    },
    {
      reason: 'для гостя',
      token: () => actors.guest.token,
      status: 403,
      message: 'Admin access required',
    },
  ];

  function expectDenied(
    test: request.Test,
    access: (typeof deniedWrites)[number],
  ) {
    const { status, message } = access;
    const token = access.token();
    const pending =
      token === undefined ? test : test.auth(token, { type: 'bearer' });
    return pending.expect(status, { status, message, violations: {} });
  }

  function post() {
    return request(api.server)
      .post('/movies')
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function put(id: string) {
    return request(api.server)
      .put(`/movies/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  function remove(id: string) {
    return request(api.server)
      .delete(`/movies/${id}`)
      .auth(actors.admin.token, { type: 'bearer' });
  }

  async function expectReadable(expected: MovieBody) {
    const response = await request(api.server)
      .get(`/movies/${expected.id}`)
      .auth(actors.user.token, { type: 'bearer' })
      .expect(200);
    expect(sortedDirectors(response.body as MovieBody)).toEqual(expected);
  }

  async function expectPoster(path: string | null) {
    expect(path).toMatch(/^\/uploads\/movies\/[^/]+\.png$/);
    const url = path as string;
    const image = await request(api.server)
      .get(url)
      .expect('Content-Type', 'image/png')
      .expect(200);
    expect(image.body).toEqual(PNG_IMAGE);
    return url;
  }

  async function movieWithPoster(name: string) {
    const response = await post()
      .field('title', name)
      .field('genre', 'Драма')
      .field('releaseYear', '2005')
      .field('directorIds[]', ethan.id)
      .attach('poster', PNG_IMAGE, `movies-${name}.png`)
      .expect(201);
    return response.body as MovieBody;
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const directors = api.db.getRepository(Director);
    [joel, ethan, lana] = await directors.save(
      directors.create([
        { fullName: 'Джоэл Коэн', comment: 'Режиссёр и сценарист' },
        { fullName: 'Итан Коэн' },
        { fullName: 'Лана Вачовски' },
      ]),
    );

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousMonth = new Date(monthStart.getTime() - 1000);
    const movies = api.db.getRepository(Movie);
    // В фильтр по Джоэлу попадают только три неизменяемые карточки.
    const catalog = await movies.save(
      movies.create([
        {
          title: 'Fargo',
          genre: 'Криминал',
          releaseYear: 1996,
          directors: [joel],
          createdAt: previousMonth,
        },
        {
          title: 'No Country for Old Men',
          genre: 'Триллер',
          releaseYear: 2007,
          directors: [joel, ethan],
          createdAt: monthStart,
        },
        {
          title: 'The Tragedy of Macbeth',
          releaseYear: 2021,
          directors: [joel],
          createdAt: previousMonth,
        },
        {
          title: 'Без изменений',
          genre: 'Драма',
          directors: [ethan],
          createdAt: previousMonth,
        },
        {
          title: 'До переименования',
          releaseYear: 1999,
          directors: [ethan],
          createdAt: previousMonth,
        },
        {
          title: 'Без режиссёров после правки',
          directors: [ethan, lana],
          createdAt: previousMonth,
        },
      ]),
    );
    [fargo, noCountry, macbeth, protectedMovie, toReassign, toUnlink] =
      catalog.map(movieBody);
    toDelete = await movies.save(
      movies.create({
        title: 'На удаление',
        directors: [lana],
        createdAt: previousMonth,
      }),
    );
    keepPoster = await movieWithPoster('keep');
    removePoster = await movieWithPoster('remove');
    replacePoster = await movieWithPoster('replace');
    catalogIds = [...catalog, toDelete, keepPoster, removePoster, replacePoster]
      .map(({ id }) => id)
      .sort();

    await api.db.getRepository(UserMovie).insert([
      {
        userId: actors.user.id,
        movieId: fargo.id,
        rating: 0,
        watchedAt: previousMonth,
        comment: 'Личный отзыв',
      },
      { userId: actors.admin.id, movieId: fargo.id, rating: 95 },
      { userId: actors.admin.id, movieId: noCountry.id, rating: null },
    ]);
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /movies', () => {
    it.each(noSession)('возвращает 401 $reason', (access) =>
      expectDenied(request(api.server).get('/movies'), access),
    );

    it.each(readers)(
      '$name видит фильмы с режиссёрами без данных личных списков',
      async ({ role }) => {
        const result = await request(api.server)
          .get('/movies')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200);
        const movies = (result.body as MovieBody[]).map(sortedDirectors);
        expect(movies.map(({ id }) => id).sort()).toEqual(catalogIds);
        expect(movies).toEqual(
          expect.arrayContaining([fargo, noCountry, macbeth]),
        );
      },
    );

    it('по directorId возвращает только фильмы режиссёра со всеми соавторами', async () => {
      const result = await request(api.server)
        .get('/movies')
        .query({ directorId: joel.id })
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200);
      const movies = (result.body as MovieBody[]).map(sortedDirectors);
      expect(movies.sort(byId)).toEqual([fargo, noCountry, macbeth].sort(byId));
    });

    it('возвращает пустой список для отсутствующего режиссёра', async () => {
      await request(api.server)
        .get('/movies')
        .query({ directorId: MISSING_ID })
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, []);
    });

    it.each([
      { sortBy: 'title', sortOrder: 'ASC', first: () => fargo },
      { sortBy: 'releaseYear', sortOrder: 'DESC', first: () => macbeth },
    ])(
      'применяет limit после фильтра и сортировки $sortBy $sortOrder',
      async ({ sortBy, sortOrder, first }) => {
        await request(api.server)
          .get('/movies')
          .query({ directorId: joel.id, sortBy, sortOrder, limit: 1 })
          .auth(actors.guest.token, { type: 'bearer' })
          .expect(200, [first()]);
      },
    );
  });

  describe('GET /movies/stats', () => {
    it.each(noSession)('возвращает 401 $reason', (access) =>
      expectDenied(request(api.server).get('/movies/stats'), access),
    );

    it.each(readers)(
      '$name видит число фильмов за месяц и среднее всех выставленных оценок с учётом нуля',
      async ({ role }) => {
        await request(api.server)
          .get('/movies/stats')
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, {
            total: catalogIds.length,
            thisMonth: 4,
            avgRating: 47.5,
          });
      },
    );
  });

  describe('GET /movies/:id', () => {
    it.each(noSession)('возвращает 401 $reason', (access) =>
      expectDenied(request(api.server).get(`/movies/${fargo.id}`), access),
    );

    it.each(readers)(
      '$name видит карточку с режиссёром без рейтинга, даты просмотра и личного отзыва',
      async ({ role }) => {
        await request(api.server)
          .get(`/movies/${fargo.id}`)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200, fargo);
      },
    );

    it.each(missingMovies)('возвращает 404 при $reason', async ({ id }) => {
      await request(api.server)
        .get(`/movies/${id}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(404, movieNotFound(id));
    });
  });

  const unknownFields = [
    { field: 'directorId', value: () => joel.id },
    { field: 'rating', value: () => 90 },
    { field: 'watchedAt', value: () => '2025-01-01T10:00:00.000Z' },
    { field: 'comment', value: () => 'Личный отзыв' },
    { field: 'id', value: () => MISSING_ID },
  ];
  const invalidFields = [
    ...unknownFields.map(({ field, value }) => ({
      reason: `лишнее поле ${field}`,
      data: () => ({ [field]: value() }),
      error: violation(field, `property ${field} should not exist`),
    })),
    {
      reason: 'нестроковое название',
      data: () => ({ title: 42 }),
      error: violation('title', 'title must be a string'),
    },
    {
      reason: 'нестроковый жанр',
      data: () => ({ genre: false }),
      error: violation('genre', 'genre must be a string'),
    },
    {
      reason: 'неверный UUID режиссёра',
      data: () => ({ directorIds: ['not-a-uuid'] }),
      error: violation(
        'directorIds',
        'each value in directorIds must be a UUID',
      ),
    },
    {
      reason: 'дублирование режиссёра',
      data: () => ({ directorIds: [joel.id, joel.id] }),
      error: violation(
        'directorIds',
        "All directorIds's elements must be unique",
      ),
    },
    {
      reason: 'ссылку на отсутствующего режиссёра среди существующих',
      data: () => ({ directorIds: [joel.id, MISSING_ID] }),
      error: violation(
        'directorIds',
        'Произошла ошибка при обработке режиссёров фильма',
        'Один или несколько режиссёров не найдены',
      ),
    },
  ];

  describe('POST /movies', () => {
    async function expectCreated(
      created: MovieBody,
      fields: Omit<MovieBody, 'id' | 'createdAt' | 'updatedAt'>,
    ) {
      const { id, createdAt, updatedAt } = created;
      expect(id).toMatch(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
      expect(createdAt).toBe(new Date(createdAt).toISOString());
      expect(updatedAt).toBe(new Date(updatedAt).toISOString());
      const expected = { id, ...fields, createdAt, updatedAt };
      expect(sortedDirectors(created)).toEqual(expected);
      await expectReadable(expected);
    }

    it.each(deniedWrites)(
      'отклоняет создание $reason с кодом $status',
      async (access) => {
        const title = `Запрещено ${access.reason}`;
        await expectDenied(
          request(api.server).post('/movies').send({ title }),
          access,
        );
        const result = await request(api.server)
          .get('/movies')
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200);
        expect(
          (result.body as MovieBody[]).map((movie) => movie.title),
        ).not.toContain(title);
      },
    );

    it('возвращает оба лишних поля под их именами', async () => {
      await post()
        .send({ title: 'Премьера', extra: 1, other: 2 })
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
        .send({ title: 'Премьера', directorIds: ['bad', 'bad'] })
        .expect(
          422,
          violation('directorIds', 'each value in directorIds must be a UUID'),
        );
    });

    it('отказывает гостю до проверки обязательных полей', async () => {
      await request(api.server)
        .post('/movies')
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
        scenario: 'только с названием',
        fields: () => ({}),
        directors: () => [],
      },
      {
        scenario: 'с двумя режиссёрами в JSON',
        fields: () => ({ directorIds: [joel.id, ethan.id] }),
        directors: () => [joel, ethan],
      },
    ])(
      'администратор создаёт фильм $scenario',
      async ({ fields, directors }) => {
        const title = 'Премьера';
        const response = await post()
          .send({ title, ...fields() })
          .expect(201);
        const created = response.body as MovieBody;
        try {
          await expectCreated(created, {
            title,
            genre: null,
            releaseYear: null,
            poster: null,
            directors: directors().map(directorBody).sort(byId),
          });
        } finally {
          await remove(created.id).expect(200);
        }
      },
    );

    it('администратор создаёт фильм с двумя режиссёрами и доступным по HTTP постером через multipart', async () => {
      const response = await post()
        .field('title', 'The Big Lebowski')
        .field('genre', 'Комедия')
        .field('releaseYear', '1998')
        .field('directorIds[]', joel.id)
        .field('directorIds[]', ethan.id)
        .attach('poster', PNG_IMAGE, 'movies-lebowski.png')
        .expect(201);
      const created = response.body as MovieBody;
      try {
        await expectCreated(created, {
          title: 'The Big Lebowski',
          genre: 'Комедия',
          releaseYear: 1998,
          poster: created.poster,
          directors: [directorBody(joel), directorBody(ethan)].sort(byId),
        });
        await expectPoster(created.poster);
      } finally {
        await remove(created.id).expect(200);
      }
    });

    it('требует название фильма', async () => {
      await post()
        .send({})
        .expect(422, violation('title', 'title must be a string'));
    });

    it('отклоняет название из пробелов', async () => {
      await post()
        .send({ title: '   ' })
        .expect(
          422,
          violation(
            'title',
            'Произошла ошибка при создании фильма',
            'Название обязательно',
          ),
        );
    });

    it.each(invalidFields)('отклоняет $reason', async ({ data, error }) => {
      await post()
        .send({ title: 'Новый фильм', ...data() })
        .expect(422, error);
    });
  });

  describe('PUT /movies/:id', () => {
    async function expectUpdated(
      response: request.Response,
      expected: MovieBody,
    ) {
      const updated = sortedDirectors(response.body as MovieBody);
      expect(updated.updatedAt).toBe(new Date(updated.updatedAt).toISOString());
      expect(updated).toEqual({ ...expected, updatedAt: updated.updatedAt });
      await expectReadable(updated);
    }

    it.each(deniedWrites)(
      'отклоняет правку $reason с кодом $status и сохраняет исходную карточку',
      async (access) => {
        await expectDenied(
          request(api.server)
            .put(`/movies/${protectedMovie.id}`)
            .send({ title: 'Правка без прав' }),
          access,
        );
        await expectReadable(protectedMovie);
      },
    );

    it('администратор заменяет список режиссёров при переименовании', async () => {
      const title = 'The Matrix';
      const response = await put(toReassign.id)
        .send({ title, directorIds: [lana.id] })
        .expect(200);
      await expectUpdated(response, {
        ...toReassign,
        title,
        directors: [directorBody(lana)],
      });
    });

    it('пустой массив directorIds снимает все связи с режиссёрами', async () => {
      const response = await put(toUnlink.id)
        .send({ directorIds: [] })
        .expect(200);
      await expectUpdated(response, { ...toUnlink, directors: [] });
    });

    it('при очистке жанра и года сохраняет пропущенные связи и постер с removePoster=false', async () => {
      const response = await put(keepPoster.id)
        .send({ genre: null, releaseYear: null, removePoster: false })
        .expect(200);
      await expectUpdated(response, {
        ...keepPoster,
        genre: null,
        releaseYear: null,
      });
      await expectPoster(keepPoster.poster);
    });

    it('удаляет постер по логическому флагу removePoster', async () => {
      const oldPoster = await expectPoster(removePoster.poster);
      const response = await put(removePoster.id)
        .send({ removePoster: true })
        .expect(200);
      await expectUpdated(response, { ...removePoster, poster: null });
      await request(api.server).get(oldPoster).expect(404);
    });

    it('заменяет постер через multipart и закрывает доступ по прежнему адресу', async () => {
      const oldPoster = await expectPoster(replacePoster.poster);
      const response = await put(replacePoster.id)
        .attach('poster', PNG_IMAGE, 'movies-replaced.png')
        .expect(200);
      const { poster } = response.body as MovieBody;
      expect(poster).not.toBe(oldPoster);
      await expectUpdated(response, { ...replacePoster, poster });
      await expectPoster(poster);
      await request(api.server).get(oldPoster).expect(404);
    });

    it('отклоняет строковый removePoster в multipart', async () => {
      await put(protectedMovie.id)
        .field('removePoster', 'true')
        .expect(
          422,
          violation('removePoster', 'removePoster must be a boolean value'),
        );
      await expectReadable(protectedMovie);
    });

    it.each(['   ', null])('отклоняет пустое название %p', async (title) => {
      await put(protectedMovie.id)
        .send({ title })
        .expect(
          422,
          violation(
            'title',
            'Произошла ошибка при обновлении фильма',
            'Название не может быть пустым',
          ),
        );
      await expectReadable(protectedMovie);
    });

    it.each(invalidFields)(
      'отклоняет $reason без частичного обновления фильма',
      async ({ data, error }) => {
        await put(protectedMovie.id)
          .send({ title: 'Не сохранять', ...data() })
          .expect(422, error);
        await expectReadable(protectedMovie);
      },
    );

    it.each(missingMovies)('возвращает 404 при $reason', async ({ id }) => {
      await put(id)
        .send({ title: 'Новое название' })
        .expect(404, movieNotFound(id));
    });
  });

  describe('DELETE /movies/:id', () => {
    it.each(deniedWrites)(
      'отклоняет удаление $reason с кодом $status и сохраняет фильм',
      async (access) => {
        await expectDenied(
          request(api.server).delete(`/movies/${protectedMovie.id}`),
          access,
        );
        await expectReadable(protectedMovie);
      },
    );

    it('администратор удаляет фильм, которого нет в личных списках', async () => {
      try {
        await remove(toDelete.id).expect(200, '');
        await request(api.server)
          .get(`/movies/${toDelete.id}`)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(404, movieNotFound(toDelete.id));
      } finally {
        await api.db.getRepository(Movie).save(toDelete);
      }
    });

    it('возвращает 409 и сохраняет фильм в каталоге и личном списке', async () => {
      await remove(fargo.id).expect(409, {
        status: 409,
        message: 'Фильм используется в пользовательских списках',
        violations: {},
      });
      await expectReadable(fargo);
      const result = await request(api.server)
        .get('/user-movies')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200);
      expect(result.body).toMatchObject([
        {
          userId: actors.user.id,
          rating: 0,
          comment: 'Личный отзыв',
          movie: fargo,
        },
      ]);
    });

    it.each(missingMovies)('возвращает 404 при $reason', async ({ id }) => {
      await remove(id).expect(404, movieNotFound(id));
    });
  });
});
