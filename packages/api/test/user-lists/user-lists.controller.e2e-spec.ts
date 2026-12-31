import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Author } from '../../src/authors/entities/author.entity';
import { Book } from '../../src/books/entities/book.entity';
import { Director } from '../../src/directors/entities/director.entity';
import { Game } from '../../src/games/entities/game.entity';
import { Movie } from '../../src/movies/entities/movie.entity';
import { Series } from '../../src/series/entities/series.entity';
import { UserBook } from '../../src/user-lists/entities/user-book.entity';
import { UserGame } from '../../src/user-lists/entities/user-game.entity';
import { UserMovie } from '../../src/user-lists/entities/user-movie.entity';
import { UserSeries } from '../../src/user-lists/entities/user-series.entity';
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

const lists = ['books', 'movies', 'series', 'games'] as const;
type List = (typeof lists)[number];

interface Metadata {
  id: string;
  createdAt: string;
  updatedAt: string;
}

interface Person extends Metadata {
  fullName: string;
  photo: string | null;
  comment: string | null;
}

interface CatalogBook extends Metadata {
  title: string;
  genre: string | null;
  pageCount: number | null;
  publishYear: number | null;
  cover: string | null;
}

interface CatalogMovie extends Metadata {
  title: string;
  genre: string | null;
  releaseYear: number | null;
  poster: string | null;
  directors: Person[];
}

interface Catalog {
  book: CatalogBook;
  authors: Person[];
  movie: CatalogMovie;
  series: Series;
  game: Game;
}

interface PersonalEntry extends Metadata {
  userId: string;
  rating: number | null;
  comment: string | null;
}

interface BookEntry extends PersonalEntry {
  bookId: string;
  readAt: string | null;
  book: CatalogBook & { authors: Person[] };
}

interface MovieEntry extends PersonalEntry {
  watchedAt: string | null;
  movie: CatalogMovie;
}

interface ApiError {
  status: number;
  message: string;
  violations: Record<string, string>;
}

const uuid: unknown = expect.stringMatching(
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
);
const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);
const uuidError = 'Validation failed (uuid is expected)';
const invalidId = {
  status: 404,
  message: uuidError,
  violations: { id: uuidError },
};
const invalidGuid = {
  status: 404,
  message: uuidError,
  violations: { guid: uuidError },
};
const denied = { status: 403, message: 'Access denied', violations: {} };
const missingOwner = { status: 404, message: 'User not found', violations: {} };
const missingRecord = {
  status: 404,
  message: 'Record not found',
  violations: {},
};
const missingBook = {
  status: 404,
  message: 'UserBook not found',
  violations: {},
};
const missingMovie = {
  status: 404,
  message: 'UserMovie not found',
  violations: {},
};
const duplicateMovie = {
  status: 409,
  message: 'UserMovie already exists',
  violations: {},
};

function invalidField(field: string, message: string): ApiError {
  return { status: 422, message, violations: { [field]: message } };
}

const highRating = invalidField(
  'rating',
  'rating must not be greater than 100',
);
const invalidRatings = [
  {
    body: { rating: -1 },
    error: invalidField('rating', 'rating must not be less than 0'),
  },
  {
    body: { rating: 90.5 },
    error: invalidField('rating', 'rating must be an integer number'),
  },
];

function invalidDate(field: string) {
  return invalidField(field, `${field} must be a valid ISO 8601 date string`);
}

const invalidComment = invalidField('comment', 'comment must be a string');

function forbiddenField(field: string): ApiError {
  return invalidField(field, `property ${field} should not exist`);
}

const catalogDates = {
  createdAt: '2023-02-01T10:00:00.000Z',
  updatedAt: '2023-03-01T09:00:00.000Z',
};
const eventDate = '2024-01-15T17:00:00.000Z';
const entryDate = '2024-03-10T09:00:00.000Z';
const spacedTitle = '  Spaced  Movie\t ';
const ambiguousTitle = 'Две экранизации';

function dbDates({ createdAt, updatedAt }: Metadata) {
  return { createdAt: new Date(createdAt), updatedAt: new Date(updatedAt) };
}

async function seedCatalog(api: TestApi) {
  const author = {
    id: randomUUID(),
    fullName: 'Аркадий Стругацкий',
    photo: '/uploads/authors/arkady.jpg',
    comment: 'Биография автора',
    ...catalogDates,
  };
  const coauthor = {
    id: randomUUID(),
    fullName: 'Борис Стругацкий',
    photo: null,
    comment: null,
    ...catalogDates,
  };
  await api.db
    .getRepository(Author)
    .save(
      [author, coauthor].map((person) => ({ ...person, ...dbDates(person) })),
    );
  const book = {
    id: randomUUID(),
    title: 'Пикник на обочине',
    genre: 'Фантастика',
    pageCount: 224,
    publishYear: 1972,
    cover: '/uploads/books/picnic.jpg',
    ...catalogDates,
  };
  const plainBook = {
    id: randomUUID(),
    title: 'Книга без авторов',
    genre: null,
    pageCount: null,
    publishYear: null,
    cover: null,
    ...catalogDates,
  };
  await api.db.getRepository(Book).save([
    { ...book, ...dbDates(book), authors: [{ id: author.id }] },
    { ...plainBook, ...dbDates(plainBook), authors: [] },
  ]);

  const directors = [
    {
      id: randomUUID(),
      fullName: 'Режиссёр А',
      photo: '/uploads/directors/a.jpg',
      comment: 'Биография режиссёра',
      ...catalogDates,
    },
    {
      id: randomUUID(),
      fullName: 'Режиссёр Б',
      photo: null,
      comment: null,
      ...catalogDates,
    },
  ];
  await api.db
    .getRepository(Director)
    .save(directors.map((person) => ({ ...person, ...dbDates(person) })));
  const movie = {
    id: randomUUID(),
    title: 'Movie A',
    genre: 'Драма',
    releaseYear: 2020,
    poster: '/uploads/movies/a.jpg',
    directors,
    ...catalogDates,
  };
  const plainMovie = {
    id: randomUUID(),
    title: 'Movie B',
    genre: null,
    releaseYear: null,
    poster: null,
    directors: [],
    ...catalogDates,
  };
  const spacedMovie = { ...plainMovie, id: randomUUID(), title: spacedTitle };
  await api.db.getRepository(Movie).save([
    {
      ...movie,
      ...dbDates(movie),
      directors: directors.map(({ id }) => ({ id })),
    },
    { ...plainMovie, ...dbDates(plainMovie) },
    { ...spacedMovie, ...dbDates(spacedMovie) },
    { title: ambiguousTitle, releaseYear: 2000 },
    { title: ambiguousTitle, releaseYear: 2020 },
  ]);
  const catalogSeries = api.db.getRepository(Series);
  const series = catalogSeries.create({
    title: 'Первый сериал',
    totalSeasons: 6,
  });
  const otherSeries = catalogSeries.create({ title: 'Другой сериал' });
  await catalogSeries.save([series, otherSeries]);
  const games = api.db.getRepository(Game);
  const game = games.create({ title: 'Первая игра' });
  const otherGame = games.create({ title: 'Другая игра' });
  await games.save([game, otherGame]);

  const main: Catalog = { book, authors: [author], movie, series, game };
  const plain: Catalog = {
    book: plainBook,
    authors: [],
    movie: plainMovie,
    series: otherSeries,
    game: otherGame,
  };
  return { main, plain, coauthor, spacedMovie };
}

type CatalogData = Awaited<ReturnType<typeof seedCatalog>>;

// У одного владельца по записи в каждом списке. Формы PUT, GET своего
// списка и GET по GUID различаются для книг.
async function seedEntries(
  api: TestApi,
  owner: Actor,
  catalog: Catalog,
  {
    createdAt = entryDate,
    rating = 81,
    date = eventDate,
    comment = 'Личный отзыв',
    hours = 12.5,
    seasons = 3,
  }: {
    createdAt?: string;
    rating?: number | null;
    date?: string | null;
    comment?: string | null;
    hours?: number | null;
    seasons?: number | null;
  } = {},
) {
  const personal = {
    userId: owner.id,
    rating,
    comment,
    createdAt,
    updatedAt: createdAt,
  };
  const instant = date === null ? null : new Date(date);
  const milliseconds = instant === null ? null : String(instant.getTime());

  const books = {
    id: randomUUID(),
    ...personal,
    bookId: catalog.book.id,
    readAt: date,
  };
  await api.db
    .getRepository(UserBook)
    .insert({ ...books, ...dbDates(books), readAt: instant });

  const movieEntry = { id: randomUUID(), ...personal, watchedAt: date };
  await api.db.getRepository(UserMovie).insert({
    ...movieEntry,
    ...dbDates(movieEntry),
    movieId: catalog.movie.id,
    watchedAt: instant,
  });
  const movies = { ...movieEntry, movie: catalog.movie };

  const series = {
    id: randomUUID(),
    ...personal,
    seriesId: catalog.series.id,
    watchedAt: milliseconds,
    seasonsWatched: seasons,
  };
  await api.db
    .getRepository(UserSeries)
    .insert({ ...series, ...dbDates(series) });
  const games = {
    id: randomUUID(),
    ...personal,
    gameId: catalog.game.id,
    playedAt: milliseconds,
    playedHours: hours,
  };
  await api.db.getRepository(UserGame).insert({ ...games, ...dbDates(games) });

  const updated = { books, movies, series, games };
  const byGuid = { ...updated, books: { ...books, book: catalog.book } };
  const current = {
    ...updated,
    books: { ...books, book: { ...catalog.book, authors: catalog.authors } },
  };
  return { owner, updated, byGuid, current };
}

type Entries = Awaited<ReturnType<typeof seedEntries>>;

// Порядок связей и списков по GUID не задан. Собственный список проверяем
// в том порядке, в котором его вернул сервер.
function ordered<T extends { id: string }>(items: T[]) {
  return [...items].sort((a, b) => a.id.localeCompare(b.id));
}

function catalogMovie(movie: CatalogMovie) {
  return { ...movie, directors: ordered(movie.directors) };
}

function normalizeEntry(list: List, entry: unknown) {
  if (list !== 'movies') return entry;
  const row = entry as MovieEntry;
  return { ...row, movie: catalogMovie(row.movie) };
}

function expectRows(list: List, expected: object[]) {
  return (response: request.Response) => {
    const normalize = (entry: unknown) => normalizeEntry(list, entry);
    expect((response.body as unknown[]).map(normalize)).toEqual(
      expected.map(normalize),
    );
  };
}

function expectEntry(list: List, expected: object) {
  return (response: request.Response) => {
    expect(normalizeEntry(list, response.body)).toEqual(
      normalizeEntry(list, expected),
    );
  };
}

const emptyPersonal = {
  rating: null,
  comment: null,
  date: null,
  hours: null,
  seasons: null,
};
const changedDate = '2025-03-15T00:00:00.000Z';
const changedMilliseconds = String(Date.parse(changedDate));
const edits = {
  books: {
    description: 'дату прочтения',
    body: { readAt: '2025-03-15' },
    result: { readAt: changedDate },
    clear: { readAt: null },
  },
  movies: {
    description: 'дату просмотра',
    body: { watchedAt: changedDate },
    result: { watchedAt: changedDate },
    clear: { watchedAt: null },
  },
  series: {
    description: 'дату просмотра и ноль просмотренных сезонов',
    body: { watchedAt: changedDate, seasonsWatched: 0 },
    result: { watchedAt: changedMilliseconds, seasonsWatched: 0 },
    clear: { watchedAt: null, seasonsWatched: null },
  },
  games: {
    description: 'дату игры и ноль часов',
    body: { playedAt: changedDate, playedHours: 0 },
    result: { playedAt: changedMilliseconds, playedHours: 0 },
    clear: { playedAt: null, playedHours: null },
  },
};
const invalidPersonal = {
  books: [{ body: { readAt: 'не дата' }, error: invalidDate('readAt') }],
  movies: [
    { body: { watchedAt: 'не дата' }, error: invalidDate('watchedAt') },
    { body: { watchedAt: '' }, error: invalidDate('watchedAt') },
  ],
  series: [
    { body: { watchedAt: 'не дата' }, error: invalidDate('watchedAt') },
    {
      body: { seasonsWatched: -1 },
      error: invalidField(
        'seasonsWatched',
        'seasonsWatched must not be less than 0',
      ),
    },
    {
      body: { seasonsWatched: 1.5 },
      error: invalidField(
        'seasonsWatched',
        'seasonsWatched must be an integer number',
      ),
    },
  ],
  games: [
    { body: { playedAt: 'не дата' }, error: invalidDate('playedAt') },
    {
      body: { playedHours: -0.5 },
      error: invalidField('playedHours', 'playedHours must not be less than 0'),
    },
  ],
};
const catalogEdits = {
  books: {
    bookId: MISSING_ID,
    title: 'Новое название',
    genre: 'Роман',
    publishYear: 1999,
    pageCount: 1,
    cover: '/new.png',
    authorIds: [],
  },
  movies: {
    movieId: MISSING_ID,
    title: 'Новое название',
    genre: 'Комедия',
    releaseYear: 1999,
    directors: [],
    directorIds: [],
    poster: '/new.png',
  },
  series: { seriesId: MISSING_ID, title: 'Другой сериал' },
  games: { gameId: MISSING_ID, title: 'Другая игра' },
};

describe('UserListsController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let catalog: CatalogData;
  let reader: Entries;
  let older: Entries;
  let admin: Entries;
  let guest: Entries;
  let inactive: Entries;
  let empty: Actor;
  let unrated: Actor;
  let stats: Actor;
  let rejected: Entries;
  let edit: Entries;
  let partial: Entries;
  let clear: Entries;
  let adminEdit: Entries;
  let remove: Entries;
  let remaining: Entries;
  let adminRemove: Entries;
  let catalogRemove: Entries;
  let progress: Entries;
  let concurrentEdit: Entries;
  let concurrentAdmin: Entries;
  let newEntries: Actor;
  let newAdmin: Actor;
  let race: Actor;
  let movieWithZero: Actor;
  let movieWithSpaces: Actor;
  let moviesBefore: CatalogMovie[];

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    catalog = await seedCatalog(api);
    const actor = (username: string) => createActor(api, { username });
    const ownerWithRecords = async (username: string) =>
      seedEntries(api, await actor(username), catalog.main);
    older = await seedEntries(api, actors.user, catalog.plain, {
      ...emptyPersonal,
      createdAt: '2024-02-01T00:00:00.000Z',
    });
    reader = await seedEntries(api, actors.user, catalog.main);
    guest = await seedEntries(api, actors.guest, catalog.main, {
      rating: 0,
      comment: '',
      seasons: 0,
      hours: 0,
    });
    empty = await actor('empty');
    inactive = await ownerWithRecords('inactive');
    await api.db
      .getRepository(User)
      .update(inactive.owner.id, { isActive: false });

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousMonth = new Date(monthStart.getTime() - 1);
    admin = await seedEntries(api, actors.admin, catalog.plain, {
      rating: 51,
      date: monthStart.toISOString(),
    });
    unrated = await actor('unrated');
    await seedEntries(api, unrated, catalog.plain, emptyPersonal);
    stats = await actor('stats');
    await seedEntries(api, stats, catalog.main, {
      rating: 0,
      date: monthStart.toISOString(),
    });
    await seedEntries(api, stats, catalog.plain, {
      rating: 85,
      date: previousMonth.toISOString(),
    });
    const extraBook = await api.db
      .getRepository(Book)
      .save({ title: 'Без оценки' });
    await api.db.getRepository(UserBook).insert({
      userId: stats.id,
      bookId: extraBook.id,
      rating: null,
      readAt: null,
    });
    await api.db.getRepository(UserMovie).insert({
      userId: stats.id,
      movieId: catalog.spacedMovie.id,
      rating: null,
      watchedAt: null,
    });

    rejected = await ownerWithRecords('refusals');
    edit = await ownerWithRecords('edit');
    partial = await ownerWithRecords('partial');
    clear = await ownerWithRecords('clear');
    adminEdit = await ownerWithRecords('admin_edit');
    remove = await ownerWithRecords('remove');
    remaining = await seedEntries(
      api,
      remove.owner,
      catalog.plain,
      emptyPersonal,
    );
    adminRemove = await ownerWithRecords('admin_remove');
    catalogRemove = await ownerWithRecords('catalog_remove');
    progress = await ownerWithRecords('progress');
    concurrentEdit = await ownerWithRecords('concurrent_edit');
    concurrentAdmin = await ownerWithRecords('concurrent_admin');
    newEntries = await actor('add');
    newAdmin = await createActor(api, {
      username: 'admin_add',
      role: UserRole.ADMIN,
    });
    race = await actor('simultaneous_additions');
    movieWithZero = await actor('zero_rating');
    movieWithSpaces = await actor('spaces');
    moviesBefore = await movieCatalog();
  });

  afterAll(async () => {
    await api?.close();
  });

  function requiresSession(send: () => request.Test) {
    it('без токена возвращает 401', async () => {
      await send().expect('WWW-Authenticate', 'Bearer').expect(401, {
        status: 401,
        message: 'Authorization token required',
        violations: {},
      });
    });

    it.each([
      {
        session: 'с неверным токеном',
        token: () => 'invalid-token',
        message: 'Invalid token',
      },
      {
        session: 'с истёкшим токеном',
        token: () => expiredToken(actors.user),
        message: 'Token expired',
      },
      {
        session: 'с токеном отключённого пользователя',
        token: () => inactive.owner.token,
        message: 'User not found or inactive',
      },
    ])('$session возвращает 401', async ({ token, message }) => {
      await send()
        .auth(token(), { type: 'bearer' })
        .expect('WWW-Authenticate', 'Bearer')
        .expect(401, { status: 401, message, violations: {} });
    });
  }

  function currentList(list: List, owner: Actor, expected: object[]) {
    return request(api.server)
      .get(`/user-${list}`)
      .auth(owner.token, { type: 'bearer' })
      .expect('Content-Type', /application\/json/)
      .expect(200)
      .expect(expectRows(list, expected));
  }

  function unchanged(list: List, entries: Entries) {
    return currentList(list, entries.owner, [entries.current[list]]);
  }

  function unchangedGuestEntry(list: List) {
    return request(api.server)
      .get(`/user/${actors.guest.id}/${list}`)
      .auth(actors.guest.token, { type: 'bearer' })
      .expect(200)
      .expect(expectRows(list, [guest.byGuid[list]]));
  }

  function readCatalogMovie(movie: CatalogMovie) {
    return request(api.server)
      .get(`/movies/${movie.id}`)
      .auth(actors.user.token, { type: 'bearer' })
      .expect(200)
      .expect((response) => {
        expect(catalogMovie(response.body as CatalogMovie)).toEqual(
          catalogMovie(movie),
        );
      });
  }

  describe('OpenAPI чтения списков по идентификатору', () => {
    let document: OpenAPIObject;
    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('включает авторов в книгу текущего владельца и опускает их в списке по ID', () => {
      const schemas = document.components?.schemas;
      expect(schemas?.UserBook).toHaveProperty(
        'properties.book.$ref',
        '#/components/schemas/CurrentUserListBookDto',
      );
      expect(schemas?.CurrentUserListBookDto).toHaveProperty(
        'properties.authors.items.$ref',
        '#/components/schemas/BookAuthorDto',
      );
      expect(schemas?.UserBookDto).toHaveProperty(
        'properties.book.$ref',
        '#/components/schemas/UserListBookDto',
      );
      expect(schemas?.UserListBookDto).not.toHaveProperty('properties.authors');
    });

    it.each([
      {
        method: 'get',
        path: '/user-books',
        status: 200,
        schema: {
          type: 'array',
          items: { $ref: '#/components/schemas/UserBook' },
        },
      },
      {
        method: 'get',
        path: '/user-books/{id}',
        status: 200,
        schema: { $ref: '#/components/schemas/UserBook' },
      },
      {
        method: 'post',
        path: '/user-books',
        status: 201,
        schema: { $ref: '#/components/schemas/UserBook' },
      },
      {
        method: 'put',
        path: '/user-books/{id}',
        status: 200,
        schema: { $ref: '#/components/schemas/UserBookEntryDto' },
      },
    ] as const)(
      'описывает запись для $method $path',
      ({ method, path, status, schema }) => {
        expect(document.paths[path]?.[method]?.responses[status]).toMatchObject(
          {
            content: { 'application/json': { schema } },
          },
        );
      },
    );

    it.each([
      ['books', 'UserBookDto'],
      ['movies', 'UserMovie'],
      ['series', 'UserSeriesDto'],
      ['games', 'UserGameDto'],
    ])('описывает формат записей списка %s', (list, schema) => {
      const path = '/user/{guid}/' + list;
      expect(document.paths[path]?.get?.responses[200]).toMatchObject({
        content: {
          'application/json': {
            schema: {
              type: 'array',
              items: { $ref: '#/components/schemas/' + schema },
            },
          },
        },
      });
    });

    it.each([
      '/user-movies/{id}',
      ...[...lists, 'authors', 'directors'].map(
        (list) => `/user/{guid}/${list}`,
      ),
    ])('требует Bearer и описывает ошибки GET %s', (path) => {
      const operation = document.paths[path]?.get;
      expect(operation?.security).toEqual([{ bearer: [] }]);
      expect(operation?.responses[401]).toHaveProperty(
        'headers.WWW-Authenticate.schema.example',
        'Bearer',
      );
      for (const status of [401, 404, 500]) {
        expect(operation?.responses[status]).toMatchObject({
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiErrorDto' },
            },
          },
        });
      }
    });
  });

  it('учитывает понижение роли при чтении чужих списков с прежним JWT', async () => {
    const viewer = await createActor(api, {
      username: 'former_admin',
      role: UserRole.ADMIN,
    });
    const read = (path: string) =>
      request(api.server).get(path).auth(viewer.token, { type: 'bearer' });
    const entry = inactive.current.movies;
    await read(`/user-movies/${entry.id}`)
      .expect(200)
      .expect(expectEntry('movies', entry));

    await request(api.server)
      .patch(`/users/${viewer.id}/role`)
      .auth(actors.admin.token, { type: 'bearer' })
      .send({ role: UserRole.USER })
      .expect(200);
    for (const list of [...lists, 'authors', 'directors']) {
      await read(`/user/${inactive.owner.id}/${list}`).expect(
        404,
        missingOwner,
      );
    }
    await read(`/user-movies/${entry.id}`).expect(404, missingMovie);
  });

  function requiresVisibleOwner(byGuid: (guid: string) => request.Test) {
    requiresSession(() => byGuid(rejected.owner.id));

    it.each(['user', 'guest'] as const)(
      'скрывает неактивного владельца от %s даже при подмене области доступа',
      async (role) => {
        await byGuid(inactive.owner.id)
          .auth(actors[role].token, { type: 'bearer' })
          .query({ ownerScope: 'all' })
          .expect(404, missingOwner);
      },
    );

    it.each(['user', 'admin'] as const)(
      'возвращает 404 для неизвестного владельца для %s',
      async (role) => {
        await byGuid(MISSING_ID)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(404, missingOwner);
      },
    );

    it('отклоняет некорректный GUID с 404', async () => {
      await byGuid('not-a-guid')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, invalidGuid);
    });
  }

  for (const list of lists) {
    describe(`GET /user-${list}`, () => {
      requiresSession(() => request(api.server).get(`/user-${list}`));

      it('показывает USER только свои записи от новых к старым', async () => {
        await currentList(list, actors.user, [
          reader.current[list],
          older.current[list],
        ]);
      });

      it('показывает ADMIN только его собственные записи', async () => {
        await unchanged(list, admin);
      });

      it('возвращает пустой массив владельцу без записей', async () => {
        await currentList(list, empty, []);
      });

      if (list === 'books') {
        it('отказывает GUEST даже при наличии своих книг', async () => {
          await request(api.server)
            .get('/user-books')
            .auth(actors.guest.token, { type: 'bearer' })
            .expect(403, denied);
        });
      } else {
        it('показывает GUEST его собственные записи', async () => {
          await unchanged(list, guest);
        });
      }
    });

    describe(`GET /user/:guid/${list}`, () => {
      const byGuid = (guid: string) =>
        request(api.server).get(`/user/${guid}/${list}`);

      requiresVisibleOwner(byGuid);

      it.each(['user', 'guest', 'admin'] as const)(
        'для %s выбирает список другого активного владельца по GUID',
        async (role) => {
          await byGuid(rejected.owner.id)
            .auth(actors[role].token, { type: 'bearer' })
            .expect(200)
            .expect(expectRows(list, [rejected.byGuid[list]]));
        },
      );

      it('возвращает ADMIN список неактивного владельца', async () => {
        await byGuid(inactive.owner.id)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200)
          .expect(expectRows(list, [inactive.byGuid[list]]));
      });

      it('возвращает обе записи владельца, включая запись с пустыми полями', async () => {
        await byGuid(actors.user.id)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200)
          .expect((response) => {
            const rows = response.body as PersonalEntry[];
            const expected = ordered([reader.byGuid[list], older.byGuid[list]]);
            const normalize = (row: PersonalEntry) => normalizeEntry(list, row);
            expect(ordered(rows).map(normalize)).toEqual(
              expected.map(normalize),
            );
          });
      });

      it('возвращает пустой список существующего владельца без записей', async () => {
        await byGuid(empty.id)
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, []);
      });
    });
  }

  for (const list of ['books', 'movies'] as const) {
    describe(`GET /user-${list}/stats`, () => {
      const get = () => request(api.server).get(`/user-${list}/stats`);
      requiresSession(get);

      it('отказывает GUEST в чтении статистики', async () => {
        await get()
          .auth(actors.guest.token, { type: 'bearer' })
          .expect(403, denied);
      });

      it('возвращает нулевые счётчики и null вместо среднего для пустого списка', async () => {
        await get()
          .auth(empty.token, { type: 'bearer' })
          .expect(200, { total: 0, thisMonth: 0, avgRating: null });
      });

      it('считает события с начала месяца и округляет среднее оценок 0 и 85 без null', async () => {
        await get()
          .auth(stats.token, { type: 'bearer' })
          .expect(200, { total: 3, thisMonth: 1, avgRating: 43 });
      });

      it('для ADMIN считает только его записи', async () => {
        await get()
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, { total: 1, thisMonth: 1, avgRating: 51 });
      });

      it('возвращает null вместо средней оценки для непустого списка без оценок', async () => {
        await get()
          .auth(unrated.token, { type: 'bearer' })
          .expect(200, { total: 1, thisMonth: 0, avgRating: null });
      });

      it('не включает давние события и записи без даты в счётчик за месяц', async () => {
        await get()
          .auth(actors.user.token, { type: 'bearer' })
          .expect(200, { total: 2, thisMonth: 0, avgRating: 81 });
      });
    });
  }

  describe('GET /user-books/:id', () => {
    const book = (id: string) => request(api.server).get(`/user-books/${id}`);
    requiresSession(() => book(reader.current.books.id));

    it('возвращает владельцу личные поля и книгу с её авторами', async () => {
      await book(reader.current.books.id)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, reader.current.books);
    });

    it('возвращает ADMIN собственную запись', async () => {
      await book(admin.current.books.id)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(200, admin.current.books);
    });

    it.each(['user', 'admin'] as const)(
      'возвращает %s ошибку 404 для чужой записи',
      async (role) => {
        await book(rejected.current.books.id)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(404, missingBook);
      },
    );

    it('не даёт GUEST читать даже свою запись', async () => {
      await book(guest.current.books.id)
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(403, denied);
    });

    it('возвращает 404 с пустым violations для отсутствующей записи', async () => {
      await book(MISSING_ID)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, missingBook);
    });

    it('не подменяет ID записи идентификатором книги из каталога', async () => {
      await book(catalog.main.book.id)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, missingBook);
    });

    it('указывает ошибку id при неверном UUID', async () => {
      await book('not-a-uuid')
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(404, invalidId);
    });
  });

  describe('GET /user-movies/:id', () => {
    const movie = (id: string) => request(api.server).get(`/user-movies/${id}`);

    requiresSession(() => movie(reader.current.movies.id));

    it.each(['user', 'guest'] as const)(
      'скрывает от %s отзыв неактивного владельца по ID записи',
      async (role) => {
        await movie(inactive.current.movies.id)
          .auth(actors[role].token, { type: 'bearer' })
          .query({ userId: actors[role].id, ownerScope: 'all' })
          .expect(404, missingMovie);
      },
    );

    it('возвращает запись с полной карточкой и режиссёрами без movieId', async () => {
      const entry = reader.current.movies;
      await movie(entry.id)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200)
        .expect(expectEntry('movies', entry));
      await readCatalogMovie(entry.movie);
    });

    it.each(['user', 'guest', 'admin'] as const)(
      'позволяет %s прочитать чужой отзыв',
      async (role) => {
        const entry = rejected.current.movies;
        await movie(entry.id)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(200)
          .expect(expectEntry('movies', entry));
      },
    );

    it('возвращает пустой массив режиссёров и личные поля со значением null', async () => {
      await movie(older.current.movies.id)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, older.current.movies);
    });

    it('возвращает ADMIN запись неактивного владельца', async () => {
      const entry = inactive.current.movies;
      await movie(entry.id)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(200)
        .expect(expectEntry('movies', entry));
    });

    it('возвращает 404 для неизвестной записи', async () => {
      await movie(MISSING_ID)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, missingMovie);
    });

    it('отличает ID фильма от ID записи', async () => {
      await movie(catalog.main.movie.id)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, missingMovie);
    });

    it('указывает ошибку id при неверном UUID', async () => {
      await movie('not-a-uuid')
        .auth(actors.user.token, { type: 'bearer' })
        .expect(404, invalidId);
    });
  });

  async function movieCatalog() {
    const response = await request(api.server)
      .get('/movies')
      .auth(actors.user.token, { type: 'bearer' })
      .expect(200);
    return ordered((response.body as CatalogMovie[]).map(catalogMovie));
  }

  async function noMovieAdded() {
    await currentList('movies', empty, []);
    expect(await movieCatalog()).toEqual(moviesBefore);
  }

  function createChecks(
    list: List,
    validFields: object,
    noAdditions = async () => {
      await currentList(list, empty, []);
    },
  ) {
    const post = () => request(api.server).post(`/user-${list}`);
    requiresSession(() => post().send(validFields));

    it('отказывает GUEST в добавлении', async () => {
      await post()
        .auth(actors.guest.token, { type: 'bearer' })
        .send(validFields)
        .expect(403, denied);
      await unchangedGuestEntry(list);
    });

    it('проверяет роль GUEST до валидации полей', async () => {
      await post()
        .auth(actors.guest.token, { type: 'bearer' })
        .send({ userId: actors.user.id, rating: 101 })
        .expect(403, denied);
    });

    it.each(['user', 'admin'] as const)(
      'отклоняет указанный в теле userId у %s',
      async (role) => {
        await post()
          .auth(actors[role].token, { type: 'bearer' })
          .send({ ...validFields, userId: empty.id })
          .expect(422, forbiddenField('userId'));
        await noAdditions();
      },
    );

    it.each([
      ...invalidRatings,
      { body: { rating: 101 }, error: highRating },
      ...invalidPersonal[list],
      { body: { comment: 12 }, error: invalidComment },
    ])('отклоняет $body и не добавляет запись', async ({ body, error }) => {
      await post()
        .auth(empty.token, { type: 'bearer' })
        .send({ ...validFields, ...body })
        .expect(422, error);
      await noAdditions();
    });
  }

  describe('POST /user-books', () => {
    createChecks('books', { title: 'Новая книга' });

    const add = (actor: Actor) =>
      request(api.server)
        .post('/user-books')
        .auth(actor.token, { type: 'bearer' });

    async function createdBook(
      response: request.Response,
      actor: Actor,
      book: object,
      personal: object = {},
    ) {
      const row = response.body as BookEntry;
      expect({
        ...row,
        book: { ...row.book, authors: ordered(row.book.authors) },
      }).toEqual({
        id: uuid,
        userId: actor.id,
        bookId: row.book.id,
        rating: null,
        readAt: null,
        comment: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...personal,
        book: {
          id: uuid,
          genre: null,
          pageCount: null,
          publishYear: null,
          cover: null,
          authors: [],
          createdAt: timestamp,
          updatedAt: timestamp,
          ...book,
        },
      });
      expect(row.id).not.toBe(row.bookId);
      const saved = await request(api.server)
        .get(`/user-books/${row.id}`)
        .auth(actor.token, { type: 'bearer' })
        .expect(200);
      const entry = saved.body as BookEntry;
      expect({
        ...entry,
        book: { ...entry.book, authors: ordered(entry.book.authors) },
      }).toEqual({
        ...row,
        book: { ...row.book, authors: ordered(row.book.authors) },
      });
      return row;
    }

    it('привязывает существующую книгу и сохраняет её поля и авторов', async () => {
      const { book, authors } = catalog.main;
      const response = await add(newEntries)
        .send({
          title: book.title,
          genre: 'Другой жанр',
          publishYear: 2000,
          pageCount: 50,
          authorIds: [catalog.coauthor.id],
          rating: 55,
          comment: 'Мой комментарий',
        })
        .expect(201);
      await createdBook(
        response,
        newEntries,
        { ...book, authors },
        { rating: 55, comment: 'Мой комментарий' },
      );
      await request(api.server)
        .get(`/books/${book.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, { ...book, authors });
    });

    it('создаёт книгу без переноса личного комментария в каталог', async () => {
      const book = {
        title: 'Понедельник начинается в субботу',
        pageCount: 256,
        publishYear: 1965,
        genre: 'Фантастика',
      };
      const personal = { rating: 0, comment: 'Мой отзыв', readAt: eventDate };
      const response = await add(newEntries)
        .send({ ...book, ...personal })
        .expect(201);
      const created = await createdBook(response, newEntries, book, personal);
      await request(api.server)
        .get(`/books/${created.bookId}`)
        .auth(actors.guest.token, { type: 'bearer' })
        .expect(200, created.book);
    });

    it('по одному названию создаёт запись ADMIN с пустыми личными полями', async () => {
      const book = { title: 'Только название' };
      const response = await add(newAdmin).send(book).expect(201);
      await createdBook(response, newAdmin, book);
    });

    it('сохраняет пустой список авторов и явные null', async () => {
      const title = 'Книга без связей';
      const response = await add(newEntries)
        .send({
          title,
          authorIds: [],
          rating: null,
          readAt: null,
          comment: null,
        })
        .expect(201);
      await createdBook(response, newEntries, { title });
    });

    it.each([
      { count: 1, label: 'одним автором' },
      { count: 2, label: 'двумя авторами' },
    ])('связывает новую книгу с $label', async ({ count }) => {
      const authors = [...catalog.main.authors, catalog.coauthor].slice(
        0,
        count,
      );
      const title = `Книга с авторами ${count}`;
      const response = await add(newEntries)
        .send({ title, authorIds: authors.map(({ id }) => id) })
        .expect(201);
      await createdBook(response, newEntries, {
        title,
        authors: ordered(authors),
      });
    });

    it('загружает обложку новой книги и возвращает доступный по HTTP PNG', async () => {
      const title = 'Книга с обложкой';
      const response = await add(newEntries)
        .field('title', title)
        .field('rating', '100')
        .field('publishYear', '2020')
        .field('pageCount', '144')
        .attach('cover', PNG_IMAGE, 'user-lists-cover.png')
        .expect(201);
      const cover: unknown = expect.stringMatching(
        /^\/uploads\/books\/\d+-user-lists-cover\.png$/,
      );
      const row = await createdBook(
        response,
        newEntries,
        { title, cover, publishYear: 2020, pageCount: 144 },
        { rating: 100 },
      );
      await request(api.server)
        .get(row.book.cover as string)
        .expect('Content-Type', /image\/png/)
        .expect(200, PNG_IMAGE);
    });

    it.each([{}, { rating: 50 }, { title: null }, { title: 123 }])(
      'возвращает 422 для тела без строкового title %j',
      async (body) => {
        await add(empty)
          .send(body)
          .expect(422, invalidField('title', 'title must be a string'));
        await currentList('books', empty, []);
      },
    );

    it('отклоняет передачу bookId вместе с названием', async () => {
      await add(empty)
        .send({ title: catalog.main.book.title, bookId: catalog.main.book.id })
        .expect(422, forbiddenField('bookId'));
      await currentList('books', empty, []);
    });

    it('отклоняет неверный UUID в authorIds', async () => {
      await add(empty)
        .send({ title: 'Ошибка формата автора', authorIds: ['bad'] })
        .expect(
          422,
          invalidField('authorIds', 'each value in authorIds must be a UUID'),
        );
      await currentList('books', empty, []);
    });

    it('отклоняет повтор одного автора в authorIds', async () => {
      const id = catalog.coauthor.id;
      await add(empty)
        .send({ title: 'Повтор автора', authorIds: [id, id] })
        .expect(
          422,
          invalidField('authorIds', "All authorIds's elements must be unique"),
        );
      await currentList('books', empty, []);
    });

    it('при неизвестном авторе указывает только отсутствующий ID и не создаёт книгу', async () => {
      const title = 'Книга с неизвестным автором';
      await add(empty)
        .send({ title, authorIds: [catalog.coauthor.id, MISSING_ID] })
        .expect(422, {
          status: 422,
          message: 'Произошла ошибка при сохранении книги',
          violations: { authorIds: `Авторы не найдены: ${MISSING_ID}` },
        });
      await currentList('books', empty, []);
      await request(api.server)
        .get('/books')
        .query({ search: title })
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200, []);
    });
  });

  describe('POST /user-movies', () => {
    createChecks('movies', { title: 'Movie A' }, noMovieAdded);

    const add = (actor: Actor, body: object) =>
      request(api.server)
        .post('/user-movies')
        .auth(actor.token, { type: 'bearer' })
        .send(body);
    const badTitle = invalidField(
      'title',
      'title must match /\\S/ regular expression',
    );

    async function createdMovie(
      response: request.Response,
      actor: Actor,
      movie: CatalogMovie,
      personal: object = {},
    ) {
      const row = response.body as MovieEntry;
      expectEntry('movies', {
        id: uuid,
        userId: actor.id,
        createdAt: timestamp,
        updatedAt: timestamp,
        rating: null,
        comment: null,
        watchedAt: null,
        ...personal,
        movie,
      })(response);
      expect(row.id).not.toBe(movie.id);
      await request(api.server)
        .get(`/user-movies/${row.id}`)
        .auth(actor.token, { type: 'bearer' })
        .expect(200)
        .expect(expectEntry('movies', row));
      await currentList('movies', actor, [row]);
    }

    it('позволяет второму владельцу добавить тот же фильм по точному названию со своим отзывом', async () => {
      const { movie } = catalog.main;
      const personal = {
        rating: 100,
        watchedAt: eventDate,
        comment: 'Отзыв второго владельца',
      };
      const response = await add(newEntries, {
        title: movie.title,
        ...personal,
      }).expect(201);
      await createdMovie(response, newEntries, movie, personal);
      await request(api.server)
        .get(`/user-movies/${reader.current.movies.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200)
        .expect(expectEntry('movies', reader.current.movies));
      await readCatalogMovie(movie);
    });

    it('при добавлении ADMIN по одному названию оставляет личные поля пустыми', async () => {
      const { movie } = catalog.plain;
      const response = await add(newAdmin, { title: movie.title }).expect(201);
      await createdMovie(response, newAdmin, movie);
    });

    it('сохраняет оценку ноль и пустой комментарий', async () => {
      const { movie } = catalog.main;
      const response = await add(movieWithZero, {
        title: movie.title,
        rating: 0,
        comment: '',
        watchedAt: null,
      }).expect(201);
      await createdMovie(response, movieWithZero, movie, {
        rating: 0,
        comment: '',
      });
    });

    it('сохраняет пробелы и табуляцию при точном поиске названия', async () => {
      const response = await add(movieWithSpaces, {
        title: spacedTitle,
      }).expect(201);
      await createdMovie(response, movieWithSpaces, catalog.spacedMovie);
    });

    it.each([
      'Missing movie',
      'movie a',
      'Movie a',
      ' Movie A',
      'Movie A ',
      'Movie  A',
      'Movie\tA',
      'Movie',
      'Move A',
      'Spaced  Movie',
    ])(
      'при несовпадении названия %j возвращает 404 без изменений',
      async (title) => {
        await add(empty, { title }).expect(404, {
          status: 404,
          message: 'Movie not found',
          violations: {},
        });
        await noMovieAdded();
      },
    );

    it('при нескольких точных совпадениях возвращает 409 без изменений', async () => {
      await add(empty, { title: ambiguousTitle }).expect(409, {
        status: 409,
        message: 'Multiple movies have this exact title',
        violations: {},
      });
      await noMovieAdded();
    });

    it('при повторном добавлении возвращает 409 и сохраняет исходный отзыв', async () => {
      await add(rejected.owner, {
        title: catalog.main.movie.title,
        rating: 10,
        comment: 'Замена',
      }).expect(409, duplicateMovie);
      await unchanged('movies', rejected);
      expect(await movieCatalog()).toEqual(moviesBefore);
    });

    it('при 32 одновременных добавлениях сохраняет одну запись, остальные отклоняет с 409', async () => {
      const movie = catalog.main.movie;
      const results = await Promise.all(
        Array.from({ length: 32 }, () => add(race, { title: movie.title })),
      );
      const created = results.filter(({ status }) => status === 201);
      const conflicts = results.filter(({ status }) => status === 409);
      expect(created).toHaveLength(1);
      expect(conflicts).toHaveLength(31);
      for (const conflict of conflicts)
        expect(conflict.body).toEqual(duplicateMovie);
      const [success] = created;
      if (!success) throw new Error('Нет успешного добавления фильма');
      await createdMovie(success, race, movie);
    });

    it.each([
      {},
      { title: '' },
      { title: ' \t\n ' },
      { title: null },
      { title: 123 },
      { title: true },
      { title: ['Movie A'] },
      { title: { value: 'Movie A' } },
    ])('отклоняет недопустимое название в %j без изменений', async (body) => {
      await add(empty, body).expect(422, badTitle);
      await noMovieAdded();
    });

    it('отклоняет пустой массив вместо объекта', async () => {
      await add(empty, []).expect(422, badTitle);
      await noMovieAdded();
    });

    it('отклоняет массив названий вместо объекта', async () => {
      await add(empty, ['Movie A']).expect(422, {
        status: 422,
        message: 'property 0 should not exist',
        violations: {
          0: 'property 0 should not exist',
          title: badTitle.message,
        },
      });
      await noMovieAdded();
    });

    it('не принимает movieId вместо названия', async () => {
      await add(empty, { movieId: catalog.main.movie.id }).expect(422, {
        status: 422,
        message: 'property movieId should not exist',
        violations: {
          movieId: 'property movieId should not exist',
          title: badTitle.message,
        },
      });
      await noMovieAdded();
    });

    it.each([
      { field: 'movieId', value: () => catalog.main.movie.id },
      { field: 'genre', value: () => 'Комедия' },
      { field: 'releaseYear', value: () => 1999 },
      { field: 'directors', value: () => [] },
      { field: 'directorIds', value: () => [] },
      { field: 'poster', value: () => '/uploads/movies/other.jpg' },
      { field: 'extra', value: () => true },
    ])(
      'отклоняет лишнее поле $field рядом с точным названием',
      async ({ field, value }) => {
        await add(empty, {
          title: catalog.main.movie.title,
          [field]: value(),
        }).expect(422, forbiddenField(field));
        await noMovieAdded();
      },
    );

    it('указывает rating при нечисловой оценке и не добавляет фильм', async () => {
      const response = await add(empty, {
        title: catalog.main.movie.title,
        rating: 'invalid',
      }).expect(422);
      const { message } = response.body as ApiError;
      expect(message).toMatch(/^rating \S/);
      expect(response.body).toEqual(invalidField('rating', message));
      await noMovieAdded();
    });

    it('публикует в OpenAPI формат создания по названию и возможные ошибки', async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      const { components } = response.body as {
        components: {
          schemas: {
            CreateUserMovieDto: { properties: Record<string, unknown> };
          };
        };
      };
      expect(
        Object.keys(components.schemas.CreateUserMovieDto.properties).sort(),
      ).toEqual(['comment', 'rating', 'title', 'watchedAt']);
      expect(response.body).toMatchObject({
        paths: {
          '/user-movies': {
            post: {
              security: [{ bearer: [] }],
              requestBody: {
                required: true,
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/CreateUserMovieDto' },
                  },
                },
              },
              responses: {
                '201': {
                  content: {
                    'application/json': {
                      schema: { $ref: '#/components/schemas/UserMovie' },
                    },
                  },
                },
                '404': { description: 'Фильм с точным названием не найден' },
                '409': {
                  description:
                    'Несколько точных совпадений или фильм уже добавлен пользователем',
                },
                '422': {
                  description: 'Невалидное тело запроса или лишние поля',
                },
              },
            },
          },
        },
        components: {
          schemas: {
            CreateUserMovieDto: {
              type: 'object',
              required: ['title'],
              properties: {
                title: { type: 'string', minLength: 1, pattern: '\\S' },
                rating: {
                  type: 'integer',
                  nullable: true,
                  minimum: 0,
                  maximum: 100,
                },
                watchedAt: {
                  type: 'string',
                  format: 'date-time',
                  nullable: true,
                },
                comment: { type: 'string', nullable: true },
              },
            },
          },
        },
      });
    });
  });

  // DTO создания пока не принимают обязательную связь с карточкой.
  // Проверяем доступ и ошибки полей, не закрепляя ответ 500 как успех.
  describe('POST /user-series', () => {
    createChecks('series', { rating: 60, seasonsWatched: 2 });
  });

  describe('POST /user-games', () => {
    createChecks('games', { rating: 60, playedHours: 2.5 });
  });

  for (const list of lists) {
    const path = (id: string) => `/user-${list}/${id}`;
    const put = (id: string, actor: Actor, body: object) =>
      request(api.server)
        .put(path(id))
        .auth(actor.token, { type: 'bearer' })
        .send(body);
    const del = (id: string, actor: Actor) =>
      request(api.server)
        .delete(path(id))
        .auth(actor.token, { type: 'bearer' });

    async function update(
      target: Entries,
      actor: Actor,
      changes: object,
      result = changes,
    ) {
      const row = target.updated[list];
      const response = await put(row.id, actor, changes)
        .expect(200)
        .expect(expectEntry(list, { ...row, ...result, updatedAt: timestamp }));
      const { updatedAt } = response.body as PersonalEntry;
      await currentList(list, target.owner, [
        { ...target.current[list], ...result, updatedAt },
      ]);
    }

    describe(`PUT /user-${list}/:id`, () => {
      requiresSession(() =>
        request(api.server)
          .put(path(rejected.current[list].id))
          .send({ rating: 10 }),
      );

      it(`сохраняет нулевую оценку, комментарий и ${edits[list].description}`, async () => {
        const fields = { rating: 0, comment: 'Обновлённый отзыв' };
        await update(
          edit,
          edit.owner,
          { ...fields, ...edits[list].body },
          { ...fields, ...edits[list].result },
        );
      });

      it('при замене комментария пустой строкой сохраняет пропущенные поля', async () => {
        await update(partial, partial.owner, { comment: '' });
      });

      it('очищает личные поля через null, сохраняя связь с карточкой', async () => {
        await update(clear, clear.owner, {
          rating: null,
          comment: null,
          ...edits[list].clear,
        });
      });

      it('позволяет ADMIN изменить оценку чужой записи без смены владельца', async () => {
        await update(adminEdit, actors.admin, { rating: 100 });
      });

      it.each(['guest', 'user'] as const)(
        'отказывает %s в изменении чужой записи и сохраняет старые данные',
        async (role) => {
          await put(rejected.current[list].id, actors[role], {
            rating: 60,
            comment: 'Чужая правка',
          }).expect(403, denied);
          await unchanged(list, rejected);
        },
      );

      it('запрещает GUEST изменение собственной записи', async () => {
        await put(guest.current[list].id, actors.guest, { rating: 55 }).expect(
          403,
          denied,
        );
        await unchangedGuestEntry(list);
      });

      it('проверяет владельца до валидации недопустимой оценки', async () => {
        await put(rejected.current[list].id, actors.user, {
          rating: 101,
        }).expect(403, denied);
        await unchanged(list, rejected);
      });

      it('не позволяет выдать чужую запись за свою с помощью userId', async () => {
        await put(rejected.current[list].id, actors.user, {
          userId: actors.user.id,
          rating: 50,
        }).expect(403, denied);
        await unchanged(list, rejected);
      });

      it('возвращает 422 с нарушением rating при оценке 101', async () => {
        await put(rejected.current[list].id, rejected.owner, {
          rating: 101,
        }).expect(422, highRating);
      });

      it('при отказе из-за оценки 101 сохраняет прежнюю оценку и комментарий', async () => {
        await put(rejected.current[list].id, rejected.owner, {
          rating: 101,
          comment: 'Не сохранять',
        }).expect(422, highRating);
        await unchanged(list, rejected);
      });

      it.each([
        ...invalidRatings,
        ...invalidPersonal[list],
        { body: { comment: 12 }, error: invalidComment },
      ])(
        'отклоняет $body и сохраняет прежние данные',
        async ({ body, error }) => {
          await put(rejected.current[list].id, rejected.owner, body).expect(
            422,
            error,
          );
          await unchanged(list, rejected);
        },
      );

      it.each(Object.entries({ userId: MISSING_ID, ...catalogEdits[list] }))(
        'отклоняет поле %s без изменения записи и её связей',
        async (field, value) => {
          await put(rejected.current[list].id, rejected.owner, {
            [field]: value,
            rating: 50,
          }).expect(422, forbiddenField(field));
          await unchanged(list, rejected);
        },
      );

      it('отклоняет смену владельца даже для ADMIN', async () => {
        await put(rejected.current[list].id, actors.admin, {
          userId: actors.admin.id,
        }).expect(422, forbiddenField('userId'));
        await unchanged(list, rejected);
      });

      it.each(['user', 'admin'] as const)(
        'возвращает %s ошибку 404 для отсутствующей записи',
        async (role) => {
          await put(MISSING_ID, actors[role], { rating: 50 }).expect(
            404,
            missingRecord,
          );
        },
      );

      it('возвращает USER ошибку поиска записи для неверного UUID', async () => {
        await put('not-a-uuid', actors.user, { rating: 50 }).expect(
          404,
          missingRecord,
        );
      });

      it('возвращает ADMIN ошибку параметра id для неверного UUID', async () => {
        await put('not-a-uuid', actors.admin, { rating: 50 }).expect(
          404,
          invalidId,
        );
      });
    });

    describe(`DELETE /user-${list}/:id`, () => {
      requiresSession(() =>
        request(api.server).delete(path(rejected.current[list].id)),
      );

      it('владелец удаляет только выбранную запись и получает её ID', async () => {
        const { id } = remove.current[list];
        await del(id, remove.owner).expect(200, { id });
        await currentList(list, remove.owner, [remaining.current[list]]);
        await unchanged(list, rejected);
      });

      it('ADMIN удаляет последнюю запись другого владельца и оставляет его список пустым', async () => {
        const { id } = adminRemove.current[list];
        await del(id, actors.admin).expect(200, { id });
        await currentList(list, adminRemove.owner, []);
      });

      it('сохраняет запись после отказа в удалении без токена', async () => {
        await request(api.server)
          .delete(path(rejected.current[list].id))
          .expect(401, {
            status: 401,
            message: 'Authorization token required',
            violations: {},
          });
        await unchanged(list, rejected);
      });

      it.each(['guest', 'user'] as const)(
        'отказывает %s в удалении чужой записи и оставляет её в списке',
        async (role) => {
          await del(rejected.current[list].id, actors[role]).expect(
            403,
            denied,
          );
          await unchanged(list, rejected);
        },
      );

      it('запрещает GUEST удаление собственной записи', async () => {
        await del(guest.current[list].id, actors.guest).expect(403, denied);
        await unchangedGuestEntry(list);
      });

      it.each(['user', 'admin'] as const)(
        'возвращает %s ошибку 404 для отсутствующей записи',
        async (role) => {
          await del(MISSING_ID, actors[role]).expect(404, missingRecord);
        },
      );

      it('возвращает USER ошибку поиска записи для неверного UUID', async () => {
        await del('not-a-uuid', actors.user).expect(404, missingRecord);
      });

      it('возвращает ADMIN ошибку параметра id для неверного UUID', async () => {
        await del('not-a-uuid', actors.admin).expect(404, invalidId);
      });
    });
  }

  for (const list of ['books', 'movies'] as const) {
    describe(`PUT /user-${list}/:id`, () => {
      it('после изменения только оценки возвращает по ID прежнюю карточку, дату и отзыв', async () => {
        const { owner, current, updated } = progress;
        const path = `/user-${list}/${current[list].id}`;
        const response = await request(api.server)
          .put(path)
          .auth(owner.token, { type: 'bearer' })
          .send({ rating: 92 })
          .expect(200)
          .expect(
            expectEntry(list, {
              ...updated[list],
              rating: 92,
              updatedAt: timestamp,
            }),
          );
        const { updatedAt } = response.body as PersonalEntry;
        await request(api.server)
          .get(path)
          .auth(owner.token, { type: 'bearer' })
          .expect(200)
          .expect(
            expectEntry(list, { ...current[list], rating: 92, updatedAt }),
          );
      });
    });
  }

  describe('PUT /user-books/:id', () => {
    it('при одновременных правках владельца и другого USER сохраняет только правку владельца', async () => {
      const { owner, current } = concurrentEdit;
      const path = `/user-books/${current.books.id}`;
      const comment = 'Комментарий владельца';
      const [saved] = await Promise.all([
        request(api.server)
          .put(path)
          .auth(owner.token, { type: 'bearer' })
          .send({ comment })
          .expect(200)
          .expect(
            expectEntry('books', {
              ...concurrentEdit.updated.books,
              comment,
              updatedAt: timestamp,
            }),
          ),
        request(api.server)
          .put(path)
          .auth(actors.user.token, { type: 'bearer' })
          .send({ comment: 'Чужой текст' })
          .expect(403, denied),
      ]);
      const { updatedAt } = saved.body as PersonalEntry;
      await request(api.server)
        .get(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(200, { ...current.books, comment, updatedAt });
    });

    it('при одновременных правках владельца и ADMIN сохраняет одну из двух принятых оценок', async () => {
      const { owner, current, updated } = concurrentAdmin;
      const path = `/user-books/${current.books.id}`;
      const put = (actor: Actor, rating: number) =>
        request(api.server)
          .put(path)
          .auth(actor.token, { type: 'bearer' })
          .send({ rating })
          .expect(200)
          .expect(
            expectEntry('books', {
              ...updated.books,
              rating,
              updatedAt: timestamp,
            }),
          );
      const responses = await Promise.all([
        put(owner, 70),
        put(actors.admin, 80),
      ]);
      const saved = await request(api.server)
        .get(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(200);
      expect(
        responses.map((response) => ({
          ...(response.body as Omit<BookEntry, 'book'>),
          book: current.books.book,
        })),
      ).toContainEqual(saved.body);
    });
  });

  for (const { list, description, changes } of [
    {
      list: 'games',
      description: 'сохраняет дробное количество часов без округления',
      changes: { playedHours: 7.25 },
    },
    {
      list: 'series',
      description: 'изменяет число просмотренных сезонов без смены даты',
      changes: { seasonsWatched: 4 },
    },
  ] as const) {
    describe(`PUT /user-${list}/:id`, () => {
      it(description, async () => {
        const { owner, current } = progress;
        const row = current[list];
        const response = await request(api.server)
          .put(`/user-${list}/${row.id}`)
          .auth(owner.token, { type: 'bearer' })
          .send(changes)
          .expect(200)
          .expect(
            expectEntry(list, { ...row, ...changes, updatedAt: timestamp }),
          );
        const { updatedAt } = response.body as PersonalEntry;
        await currentList(list, owner, [{ ...row, ...changes, updatedAt }]);
      });
    });

    describe(`DELETE /user-${list}/:id`, () => {
      it('после удаления записи оставляет карточку в общем каталоге без изменений', async () => {
        const { owner, current } = catalogRemove;
        const { id } = current[list];
        const card = list === 'games' ? catalog.main.game : catalog.main.series;
        const getCard = () =>
          request(api.server)
            .get(`/${list}/${card.id}`)
            .auth(owner.token, { type: 'bearer' });
        const before = await getCard().expect(200);
        expect(before.body).toMatchObject({ id: card.id, title: card.title });
        await request(api.server)
          .delete(`/user-${list}/${id}`)
          .auth(owner.token, { type: 'bearer' })
          .expect(200, { id });
        await currentList(list, owner, []);
        await getCard().expect(200, before.body as object);
      });
    });
  }

  describe('DELETE /user-books/:id', () => {
    it('после удаления скрывает запись по ID и оставляет книгу с авторами в каталоге', async () => {
      const { owner, current } = catalogRemove;
      const row = current.books;
      const path = `/user-books/${row.id}`;
      await request(api.server)
        .delete(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(200, { id: row.id });
      await request(api.server)
        .get(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(404, missingBook);
      await request(api.server)
        .get(`/books/${row.bookId}`)
        .auth(owner.token, { type: 'bearer' })
        .expect(200, row.book);
    });
  });

  describe('DELETE /user-movies/:id', () => {
    it('удаляет личный отзыв, сохраняя карточку фильма и отзыв другого владельца', async () => {
      const { owner, current } = catalogRemove;
      const row = current.movies;
      const path = `/user-movies/${row.id}`;
      await request(api.server)
        .delete(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(200, { id: row.id });
      await request(api.server)
        .get(path)
        .auth(owner.token, { type: 'bearer' })
        .expect(404, missingMovie);
      await readCatalogMovie(row.movie);
      await request(api.server)
        .get(`/user-movies/${reader.current.movies.id}`)
        .auth(actors.user.token, { type: 'bearer' })
        .expect(200)
        .expect(expectEntry('movies', reader.current.movies));
    });
  });

  // У заглушек проверяем допуск, видимость владельца и формат UUID.
  // Их ответы не подтверждают создание, изменение или удаление данных.
  for (const name of ['authors', 'directors'] as const) {
    for (const method of ['get', 'post', 'put', 'delete'] as const) {
      const byId = method === 'put' || method === 'delete';
      const path = `/user-${name}${byId ? '/:id' : ''}`;
      describe(`${method.toUpperCase()} ${path}`, () => {
        const send = (id = MISSING_ID) =>
          request(api.server)[method](path.replace(':id', id));
        requiresSession(send);

        it.each(['user', 'guest', 'admin'] as const)(
          'пропускает действительную сессию %s до заглушки',
          async (role) => {
            await send()
              .auth(actors[role].token, { type: 'bearer' })
              .expect(method === 'post' ? 201 : 200);
          },
        );

        if (byId) {
          it('проверяет формат id после подтверждения сессии', async () => {
            await send('not-a-uuid')
              .auth(actors.user.token, { type: 'bearer' })
              .expect(404, invalidId);
          });
        }
      });
    }

    describe(`GET /user/:guid/${name}`, () => {
      const byGuid = (guid: string) =>
        request(api.server).get(`/user/${guid}/${name}`);
      requiresVisibleOwner(byGuid);

      it.each(['user', 'guest', 'admin'] as const)(
        'возвращает %s пустой список активного владельца',
        async (role) => {
          await byGuid(rejected.owner.id)
            .auth(actors[role].token, { type: 'bearer' })
            .expect(200, []);
        },
      );

      it('пропускает ADMIN к списку неактивного владельца', async () => {
        await byGuid(inactive.owner.id)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(200, []);
      });
    });
  }
});
