import type { OpenAPIObject } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Book } from '../../src/books/entities/book.entity';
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
  startApi,
  type TestApi,
} from '../support/api';

interface Profile {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface UserFilters {
  search?: string;
  role?: string;
  isActive?: string | boolean;
}

type ListedProfile = Omit<Profile, 'email'> & { email?: string | null };

type Changes = Partial<
  Pick<Profile, 'name' | 'username' | 'email' | 'role' | 'isActive'>
>;
type Identifier = 'UUID' | 'username';

const identifiers: Identifier[] = ['UUID', 'username'];
const missing = [MISSING_ID, 'missing_user'];
const readers = ['user', 'guest'] as const;
const viewers = ['admin', ...readers] as const;
const instant: unknown = expect.stringMatching(
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
);
const usernameFormat =
  'Username must contain 1 to 50 Latin letters, digits or underscores';
const usernameTaken = 'Username already exists';
const emailTaken = 'Email already exists';
const emailFormat = 'Email must be a valid email address';
const requiredIdentifier = 'Username or email is required';

function error(
  status: number,
  message: string,
  violations: Record<string, string> = {},
) {
  return { status, message, violations };
}

function invalid(violations: Record<string, string>) {
  const [message] = Object.values(violations);
  if (message === undefined) {
    throw new Error('Expected at least one field violation');
  }
  return error(422, message, violations);
}

function unexpectedField(field: string) {
  return invalid({ [field]: `property ${field} should not exist` });
}

const noIdentifier = invalid({
  username: requiredIdentifier,
  email: requiredIdentifier,
});
const notFound = error(404, 'User not found');
const noToken = error(401, 'Authorization token required');
const inactiveToken = error(401, 'User not found or inactive');
const adminRequired = error(403, 'Admin access required');
const cannotEdit = error(403, 'Cannot edit this user');
const cannotDeleteSelf = error(409, 'Cannot delete self');
const cannotDeleteGuest = error(409, 'Cannot delete guest account');
const emptySummary = { books: 0, movies: 0, series: 0, games: 0 };
const fullSummary = { books: 2, movies: 1, series: 3, games: 4 };

function identify(user: Pick<Profile, 'id' | 'username'>, by: Identifier) {
  if (by === 'UUID') return user.id;
  if (user.username === null) throw new Error('Для запроса нужен username');
  return user.username.toUpperCase();
}

function publicProfile({
  id,
  name,
  username,
  role,
  isActive,
  createdAt,
  updatedAt,
}: Profile) {
  return { id, name, username, role, isActive, createdAt, updatedAt };
}

function ownProfile({ id, name, username, email, role }: Actor) {
  return {
    id,
    name,
    username,
    email,
    role,
    isActive: true,
    createdAt: instant,
    updatedAt: instant,
  };
}

describe('UsersController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let personalGuest: Actor;
  let noEmail: Actor;

  // Профили без входа описаны рядом со сценариями и создаются одной вставкой в beforeAll.
  const fixtures: Profile[] = [];

  function prepareProfile<T extends string | null>(
    username: T,
    fields: Partial<Omit<Profile, 'username'>> = {},
  ) {
    const profile = {
      id: randomUUID(),
      username,
      name: `Профиль ${username}`,
      email: `${username}@profiles.dev`,
      role: UserRole.USER,
      isActive: true,
      createdAt: '2021-01-01T10:00:00.000Z',
      updatedAt: '2022-01-02T11:00:00.000Z',
      ...fields,
    };
    fixtures.push(profile);
    return profile;
  }

  const active = prepareProfile('BirchLake', {
    name: 'Northgate Meadow',
    email: 'secret.Mail@private.dev',
  });
  const inactive = prepareProfile('Dormant', {
    name: 'Northgate Hidden',
    isActive: false,
    createdAt: '2021-02-01T10:00:00.000Z',
  });
  const otherAdmin = prepareProfile('NorthAdmin', {
    name: 'Northgate Staff',
    role: UserRole.ADMIN,
    email: null,
    createdAt: '2021-03-01T10:00:00.000Z',
  });
  const oldLogin = prepareProfile('Legacy.Login@Archive.dev', {
    name: 'Архив',
    email: null,
  });

  const withoutLogin = prepareProfile(null, {
    name: 'Только почта',
    email: 'only_mail@profiles.dev',
  });

  const populated = prepareProfile('summary_populated');
  const partial = prepareProfile('summary_partial', { isActive: false });
  const summaryVisitor = prepareProfile('summary_visitor', {
    role: UserRole.GUEST,
  });
  const protectedUser = prepareProfile('protected_account');
  const byId = prepareProfile('delete_by_uuid');
  const byLogin = prepareProfile('delete_by_name', { isActive: false });
  const withCatalog = prepareProfile('delete_with_catalog');
  const rollbackCommit = prepareProfile('delete_commit_failure');
  const rollbackWrite = prepareProfile('delete_write_failure');
  const survivor = prepareProfile('surviving_owner');

  const kinds = ['books', 'movies', 'series', 'games'] as const;
  type Catalog = Record<
    (typeof kinds)[number],
    { id: string; title: string }[]
  >;

  async function addEntries(userId: string, catalog: Catalog) {
    await api.db.getRepository(UserBook).save(
      catalog.books.map(({ id }) => ({
        userId,
        bookId: id,
        rating: 0,
        comment: `Книга ${userId}`,
      })),
    );
    await api.db.getRepository(UserMovie).save(
      catalog.movies.map(({ id }) => ({
        userId,
        movieId: id,
        rating: 70,
        comment: `Фильм ${userId}`,
      })),
    );
    await api.db.getRepository(UserSeries).save(
      catalog.series.map(({ id }) => ({
        userId,
        seriesId: id,
        rating: 60,
        comment: `Сериал ${userId}`,
      })),
    );
    await api.db.getRepository(UserGame).save(
      catalog.games.map(({ id }) => ({
        userId,
        gameId: id,
        rating: 50,
        comment: `Игра ${userId}`,
      })),
    );
  }

  async function prepareLists(userId: string, counts = fullSummary) {
    const cards = (kind: keyof Catalog) =>
      Array.from({ length: counts[kind] }, (_, index) => ({
        id: randomUUID(),
        title: `${kind} ${userId} ${index}`,
      }));
    const catalog: Catalog = {
      books: cards('books'),
      movies: cards('movies'),
      series: cards('series'),
      games: cards('games'),
    };
    await api.db.getRepository(Book).save(catalog.books);
    await api.db.getRepository(Movie).save(catalog.movies);
    await api.db.getRepository(Series).save(catalog.series);
    await api.db.getRepository(Game).save(catalog.games);
    await addEntries(userId, catalog);
    return catalog;
  }

  async function createEditors() {
    const account = (username: string, role = UserRole.USER) =>
      createActor(api, { username, role });
    return {
      owner: await account('profile_owner'),
      legacyOwner: await account('legacy-owner'),
      emailOwner: await account('email_owner'),
      blankEmailOwner: await account('blank_owner'),
      caseOwner: await account('case_owner'),
      renamed: await account('former_login'),
      demoted: await account('demoted_owner'),
      disabled: await account('disabled_owner'),
      self: {
        UUID: {
          user: await account('edit_self_user_id'),
          admin: await account('edit_self_admin_id', UserRole.ADMIN),
        },
        username: {
          user: await account('edit_self_user_login'),
          admin: await account('edit_self_admin_login', UserRole.ADMIN),
        },
      },
      claimants: {
        username: await account('claim_owner_username'),
        email: await account('claim_owner_email'),
      },
      renaming: {
        owner: await account('race_target_owner'),
        admin: await account('race_target_admin'),
      },
    };
  }

  async function createRoleActors() {
    const admin = (username: string) =>
      createActor(api, { username, role: UserRole.ADMIN });
    return {
      changing: await createActor(api, { username: 'live_changes' }),
      demoted: await admin('private_demotion'),
      formerAdmin: await admin('inactive_demotion'),
      formerManager: await admin('management_demotion'),
      self: await admin('self_demotion'),
    };
  }

  async function createListFixtures() {
    await prepareLists(populated.id);
    await prepareLists(partial.id, { ...emptySummary, books: 1 });
    await prepareLists(summaryVisitor.id, { ...emptySummary, games: 2 });
    await prepareLists(protectedUser.id);
    await prepareLists(byId.id);
    await prepareLists(byLogin.id);
    await prepareLists(rollbackCommit.id);
    await prepareLists(rollbackWrite.id);
    const catalog = await prepareLists(withCatalog.id, {
      books: 2,
      movies: 2,
      series: 2,
      games: 2,
    });
    await addEntries(survivor.id, {
      books: catalog.books.slice(0, 1),
      movies: catalog.movies.slice(0, 1),
      series: catalog.series.slice(0, 1),
      games: catalog.games.slice(0, 1),
    });
    return catalog;
  }

  let editors: Awaited<ReturnType<typeof createEditors>>;
  let roleActors: Awaited<ReturnType<typeof createRoleActors>>;
  let activityActors: { disabled: Actor; restored: Actor };
  let deleted: Actor;
  let catalog: Catalog;

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    personalGuest = await createActor(api, {
      username: 'PrivateReader',
      email: 'visitor@private.dev',
      role: UserRole.GUEST,
    });
    noEmail = await createActor(api, {
      username: 'without_email',
      email: null,
    });
    editors = await createEditors();
    roleActors = await createRoleActors();
    activityActors = {
      disabled: await createActor(api, {
        username: 'disabled',
        role: UserRole.ADMIN,
      }),
      restored: await createActor(api, { username: 'restored' }),
    };
    deleted = await createActor(api, { username: 'deletedaccount' });
    await api.db.getRepository(User).insert(
      fixtures.map(({ createdAt, updatedAt, ...profile }) => ({
        ...profile,
        passwordHash: '!',
        createdAt: new Date(createdAt),
        updatedAt: new Date(updatedAt),
      })),
    );
    catalog = await createListFixtures();
  });

  afterAll(async () => {
    await api?.close();
  });

  const profile = (identifier: string, viewer = actors.admin) =>
    request(api.server)
      .get(`/users/${encodeURIComponent(identifier)}`)
      .auth(viewer.token, { type: 'bearer' });

  const list = (viewer: Actor, query: UserFilters = {}) =>
    request(api.server)
      .get('/users')
      .auth(viewer.token, { type: 'bearer' })
      .query(query);

  const edit = (identifier: string, body: object, editor = actors.admin) =>
    request(api.server)
      .patch(`/users/${encodeURIComponent(identifier)}`)
      .auth(editor.token, { type: 'bearer' })
      .send(body);

  const changeRole = (
    identifier: string,
    role: UserRole,
    editor = actors.admin,
  ) =>
    request(api.server)
      .patch(`/users/${identifier}/role`)
      .auth(editor.token, { type: 'bearer' })
      .send({ role });

  const deactivate = (identifier: string, editor = actors.admin) =>
    request(api.server)
      .patch(`/users/${identifier}/deactivate`)
      .auth(editor.token, { type: 'bearer' });

  const summary = (identifier: string, viewer = actors.admin) =>
    request(api.server)
      .get(`/users/${identifier}/deletion-summary`)
      .auth(viewer.token, { type: 'bearer' });

  const remove = (identifier: string, editor = actors.admin) =>
    request(api.server)
      .delete(`/users/${identifier}`)
      .auth(editor.token, { type: 'bearer' });

  async function read(id: string) {
    const response = await profile(id).expect(200);
    return response.body as Profile;
  }

  async function expectSaved(
    response: request.Response,
    original: Profile,
    changes: Changes,
  ) {
    expect(response.status).toBe(200);
    expect(response.body).toStrictEqual({
      ...original,
      ...changes,
      updatedAt: instant,
    });
    expect(await read(original.id)).toStrictEqual(response.body);
  }

  function checksUpdateRollback(
    username: string,
    send: (id: string) => request.Test,
  ) {
    const target = prepareProfile(username);
    it('сохраняет прежний профиль при отказе PostgreSQL на коммите', async () => {
      // Прежние строки остаются допустимыми, новое updatedAt отклоняется на COMMIT.
      await api.db.query(
        'CREATE TABLE test_update (stamp timestamp PRIMARY KEY)',
      );
      try {
        await api.db.query(`ALTER TABLE "user" ADD CONSTRAINT test_update_stamp
          FOREIGN KEY ("updatedAt") REFERENCES test_update (stamp)
          DEFERRABLE INITIALLY DEFERRED NOT VALID`);
        await send(target.id).expect(500, error(500, 'Internal server error'));
        await profile(target.id).expect(200, target);
      } finally {
        await api.db.query(
          'ALTER TABLE "user" DROP CONSTRAINT IF EXISTS test_update_stamp',
        );
        await api.db.query('DROP TABLE test_update');
      }
      await send(target.id).expect(200);
    });
  }

  function requiresSession(send: () => request.Test) {
    it('возвращает 401 без токена', async () => {
      await send().expect('WWW-Authenticate', 'Bearer').expect(401, noToken);
    });

    it('возвращает 401 с истёкшим токеном администратора', async () => {
      await send()
        .auth(expiredToken(actors.admin), { type: 'bearer' })
        .expect('WWW-Authenticate', 'Bearer')
        .expect(401, error(401, 'Token expired'));
    });
  }

  describe('OpenAPI пользователей', () => {
    let document: OpenAPIObject;
    const userRef = { $ref: '#/components/schemas/UserDto' };
    const summaryRef = { $ref: '#/components/schemas/UserDeletionSummaryDto' };
    const errorRef = { $ref: '#/components/schemas/ApiErrorDto' };
    const roles = ['ADMIN', 'USER', 'GUEST'];
    const identifierPath = '/users/{identifier}';

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('описывает ровно семь операций без регистрации в Users', () => {
      const operations = Object.entries(document.paths)
        .filter(([path]) => path === '/users' || path.startsWith('/users/'))
        .flatMap(([path, item]) =>
          Object.keys(item ?? {}).map((method) => `${method} ${path}`),
        );
      expect(operations.sort()).toStrictEqual([
        'delete /users/{identifier}',
        'get /users',
        'get /users/{identifier}',
        'get /users/{identifier}/deletion-summary',
        'patch /users/{identifier}',
        'patch /users/{identifier}/deactivate',
        'patch /users/{identifier}/role',
      ]);
    });

    it('описывает необязательные параметры списка с точными типами', () => {
      expect(document.paths['/users']?.get?.parameters).toMatchObject([
        {
          name: 'search',
          in: 'query',
          required: false,
          schema: { type: 'string', pattern: '\\S' },
        },
        {
          name: 'role',
          in: 'query',
          required: false,
          schema: { type: 'string', enum: roles },
        },
        {
          name: 'isActive',
          in: 'query',
          required: false,
          schema: { type: 'boolean' },
        },
      ]);
    });

    it('требует все поля профиля кроме email и не раскрывает хеш', () => {
      const schema = document.components?.schemas?.UserDto;
      expect(schema).toMatchObject({
        required: [
          'id',
          'name',
          'username',
          'role',
          'isActive',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          username: { type: 'string', nullable: true },
          email: { type: 'string', nullable: true },
          role: { type: 'string', enum: roles },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      });
      expect(schema).not.toHaveProperty('properties.passwordHash');
      expect(schema).not.toHaveProperty('properties.password');
    });

    it('различает пропуск и null в PATCH и отделяет изменение роли', () => {
      const patch = document.components?.schemas?.UpdateUserDto;
      expect(patch).toHaveProperty('additionalProperties', false);
      expect(patch).not.toHaveProperty('required');
      expect(patch).toMatchObject({
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 255 },
          username: {
            type: 'string',
            nullable: true,
            minLength: 1,
            maxLength: 50,
            pattern: '^[A-Za-z0-9_]+$',
          },
          email: { type: 'string', nullable: true, format: 'email' },
        },
      });
      expect(patch).not.toHaveProperty('properties.name.nullable', true);
      expect(patch).not.toHaveProperty('properties.role');
      expect(patch).not.toHaveProperty('properties.isActive');
      expect(patch).not.toHaveProperty('properties.passwordHash');
      const changeRole = document.components?.schemas?.ChangeUserRoleDto;
      expect(changeRole).toHaveProperty('additionalProperties', false);
      expect(changeRole).toMatchObject({
        required: ['role'],
        properties: { role: { type: 'string', enum: roles } },
      });
      expect(changeRole).not.toHaveProperty('properties.role.nullable', true);
    });

    it('описывает четыре обязательных неотрицательных целых счётчика', () => {
      const schema = document.components?.schemas?.UserDeletionSummaryDto;
      expect(schema).toHaveProperty('required', kinds);
      for (const kind of kinds) {
        expect(schema).toHaveProperty(
          `properties.${kind}`,
          expect.objectContaining({ type: 'integer', minimum: 0 }),
        );
      }
    });

    it.each([
      {
        method: 'get',
        path: '/users',
        schema: { type: 'array', items: userRef },
        body: null,
        errors: [422],
      },
      {
        method: 'get',
        path: identifierPath,
        schema: userRef,
        body: null,
        errors: [404],
      },
      {
        method: 'patch',
        path: identifierPath,
        schema: userRef,
        body: 'UpdateUserDto',
        errors: [400, 403, 404, 409, 415, 422],
      },
      {
        method: 'patch',
        path: `${identifierPath}/role`,
        schema: userRef,
        body: 'ChangeUserRoleDto',
        errors: [400, 403, 404, 409, 415, 422],
      },
      {
        method: 'patch',
        path: `${identifierPath}/deactivate`,
        schema: userRef,
        body: null,
        errors: [400, 403, 404, 409, 422],
      },
      {
        method: 'get',
        path: `${identifierPath}/deletion-summary`,
        schema: summaryRef,
        body: null,
        errors: [403, 404, 409],
      },
      {
        method: 'delete',
        path: identifierPath,
        schema: null,
        body: null,
        errors: [403, 404, 409],
      },
    ] as const)(
      'описывает Bearer, вход и ответы $method $path',
      ({ method, path, schema, body, errors }) => {
        const operation = document.paths[path]?.[method];
        expect(operation?.security).toEqual([{ bearer: [] }]);
        if (path !== '/users') {
          expect(operation?.parameters).toMatchObject([
            {
              name: 'identifier',
              required: true,
              in: 'path',
              schema: { type: 'string' },
            },
          ]);
        }
        if (body) {
          expect(operation?.requestBody).toStrictEqual({
            required: true,
            content: {
              'application/json': {
                schema: { $ref: `#/components/schemas/${body}` },
              },
            },
          });
        } else {
          expect(operation?.requestBody).toBeUndefined();
        }
        const responses = operation?.responses;
        const success = schema ? 200 : 204;
        expect(Object.keys(responses ?? {}).sort()).toEqual(
          [success, 401, ...errors, 500].map(String).sort(),
        );
        if (schema) {
          expect(responses?.[200]).toHaveProperty('content', {
            'application/json': { schema },
          });
        } else {
          expect(responses?.[204]).not.toHaveProperty('content');
        }
        expect(responses?.[401]).toHaveProperty('headers.WWW-Authenticate');
        for (const code of [401, ...errors, 500]) {
          expect(responses?.[code]).toHaveProperty('content', {
            'application/json': { schema: errorRef },
          });
        }
      },
    );
  });

  describe('GET /users/:identifier', () => {
    const numeric = prepareProfile('12345');
    const uuidLogin = prepareProfile('11111111-1111-4111-8111-111111111111');
    prepareProfile(active.id);

    requiresSession(() => request(api.server).get(`/users/${active.id}`));

    it('возвращает 401 с повреждённым токеном', async () => {
      await request(api.server)
        .get(`/users/${active.id}`)
        .auth('invalid', { type: 'bearer' })
        .expect(401, error(401, 'Invalid token'));
    });

    it.each(viewers)(
      'показывает %s собственный профиль с ключом email',
      async (role) => {
        const owner = actors[role];
        const response = await profile(owner.id, owner)
          .expect('Content-Type', /json/)
          .expect(200);
        expect(response.body).toStrictEqual(ownProfile(owner));
      },
    );

    it('возвращает владельцу без почты email со значением null', async () => {
      const response = await profile(noEmail.id, noEmail).expect(200);
      expect(response.body).toStrictEqual({
        ...ownProfile(noEmail),
        email: null,
      });
    });

    it('показывает почту владельцу личного аккаунта с ролью GUEST', async () => {
      const response = await profile(personalGuest.id, personalGuest).expect(
        200,
      );
      expect(response.body).toStrictEqual(ownProfile(personalGuest));
    });

    it('не открывает чужой email по параметрам доступа из запроса', async () => {
      await profile(active.id, actors.user)
        .query({ actorId: active.id, readScope: 'all' })
        .expect(200, publicProfile(active));
    });

    it('возвращает общий гостевой профиль по логину guest', async () => {
      const response = await profile('guest', actors.guest).expect(200);
      expect(response.body).toStrictEqual({
        id: actors.guest.id,
        username: 'guest',
        name: 'Гость',
        email: null,
        role: UserRole.GUEST,
        isActive: true,
        createdAt: instant,
        updatedAt: instant,
      });
    });

    it('находит пользователя по числовому логину', async () => {
      await profile('12345').expect(200, numeric);
    });

    it('выбирает UUID при совпадении с логином другого пользователя', async () => {
      await profile(active.id.toUpperCase()).expect(200, active);
    });

    it('не ищет UUID в логинах, если такой записи по ID нет', async () => {
      await profile(uuidLogin.username).expect(404, notFound);
    });

    it('не принимает адрес почты за идентификатор профиля', async () => {
      await profile('secret.Mail@private.dev').expect(404, notFound);
    });

    it('находит по старому логину в формате почты без учёта регистра', async () => {
      await profile('legacy.login@archive.DEV', actors.user).expect(
        200,
        publicProfile(oldLogin),
      );
    });

    it.each(identifiers)(
      'показывает администратору все поля активного профиля по %s',
      async (by) => {
        await profile(identify(active, by)).expect(200, active);
      },
    );

    it.each(identifiers)(
      'показывает администратору неактивный профиль по %s',
      async (by) => {
        await profile(identify(inactive, by)).expect(200, inactive);
      },
    );

    it('показывает администратору null при отсутствии почты', async () => {
      await profile(otherAdmin.id).expect(200, otherAdmin);
    });

    for (const role of readers) {
      it(`показывает ${role} профиль без логина со скрытой почтой`, async () => {
        await profile(withoutLogin.id, actors[role]).expect(
          200,
          publicProfile(withoutLogin),
        );
      });

      it.each(identifiers)(
        `скрывает от ${role} ключ email чужого профиля по %s`,
        async (by) => {
          await profile(identify(active, by), actors[role]).expect(
            200,
            publicProfile(active),
          );
        },
      );

      it(`скрывает от ${role} ключ email даже при пустой почте`, async () => {
        await profile(otherAdmin.id, actors[role]).expect(
          200,
          publicProfile(otherAdmin),
        );
      });

      it.each(identifiers)(
        `скрывает от ${role} неактивный профиль по %s за 404`,
        async (by) => {
          await profile(identify(inactive, by), actors[role]).expect(
            404,
            notFound,
          );
        },
      );
    }

    for (const role of viewers) {
      it.each(missing)(
        `возвращает ${role} 404 для отсутствующего профиля %s`,
        async (id) => {
          await profile(id, actors[role]).expect(404, notFound);
        },
      );
    }
  });

  describe('GET /users', () => {
    requiresSession(() => request(api.server).get('/users'));

    it('включает email и даты всех профилей в ответ администратора', async () => {
      const response = await list(actors.admin)
        .expect('Content-Type', /json/)
        .expect(200);
      const users = response.body as Profile[];
      expect(users).toContainEqual(ownProfile(actors.admin));
      expect(users).toContainEqual(inactive);
      expect(users).toContainEqual(ownProfile(actors.guest));
      for (const user of users) {
        expect(user).toHaveProperty('email');
        expect(user.createdAt).toEqual(instant);
        expect(user.updatedAt).toEqual(instant);
      }
    });

    it.each(readers)(
      'показывает %s только активные профили и только свою почту',
      async (role) => {
        const viewer = actors[role];
        const response = await list(viewer).expect(200);
        const users = response.body as ListedProfile[];
        expect(users).toContainEqual(ownProfile(viewer));
        expect(users).toContainEqual(publicProfile(active));
        expect(users.filter((user) => 'email' in user)).toStrictEqual([
          ownProfile(viewer),
        ]);
        for (const user of users) {
          expect(user.isActive).toBe(true);
          expect(user.updatedAt).toEqual(instant);
        }
      },
    );

    it('показывает почту в собственной строке личного аккаунта с ролью GUEST', async () => {
      const response = await list(personalGuest, {
        search: 'privatereader',
      }).expect(200);
      expect(response.body).toStrictEqual([ownProfile(personalGuest)]);
    });

    it('возвращает администратору результаты от новых профилей к старым', async () => {
      await list(actors.admin, { search: 'nOrThGaTe' }).expect(200, [
        otherAdmin,
        inactive,
        active,
      ]);
    });

    it.each([
      { filter: { role: UserRole.ADMIN }, expected: [otherAdmin] },
      { filter: { role: UserRole.USER }, expected: [inactive, active] },
      { filter: { isActive: true }, expected: [otherAdmin, active] },
      { filter: { isActive: false }, expected: [inactive] },
      { filter: { role: UserRole.USER, isActive: true }, expected: [active] },
      { filter: { role: UserRole.ADMIN, isActive: false }, expected: [] },
    ])(
      'применяет фильтр $filter администратора вместе с поиском',
      async ({ filter, expected }) => {
        await list(actors.admin, { search: 'northgate', ...filter }).expect(
          200,
          expected,
        );
      },
    );

    it('находит для администратора по фрагменту почты без учёта регистра', async () => {
      await list(actors.admin, { search: 'MAIL@PRIV' }).expect(200, [active]);
    });

    for (const role of readers) {
      it.each([
        { isActive: false },
        { role: UserRole.ADMIN },
        { isActive: false, role: UserRole.GUEST },
      ])(
        `игнорирует фильтр %j от ${role} и возвращает только активных`,
        async (filter) => {
          await list(actors[role], { search: 'northgate', ...filter }).expect(
            200,
            [publicProfile(otherAdmin), publicProfile(active)],
          );
        },
      );

      it(`скрывает от ${role} совпадения по чужой почте`, async () => {
        await list(actors[role], { search: 'MAIL@PRIV' }).expect(200, []);
      });
    }

    it('не ищет даже по собственной почте пользователя', async () => {
      await list(actors.user, { search: 'USER@TEST.DEV' }).expect(200, []);
    });

    it('не ищет даже по собственной почте аккаунта с ролью GUEST', async () => {
      await list(personalGuest, { search: 'visitor@private' }).expect(200, []);
    });

    for (const role of viewers) {
      it.each([
        { field: 'имени', search: 'GATE mEAD', target: active },
        { field: 'логина', search: 'irCHla', target: active },
        {
          field: 'старого логина с @',
          search: 'CY.LOGIN@arch',
          target: oldLogin,
        },
      ])(
        `находит для ${role} по фрагменту $field без учёта регистра`,
        async ({ search, target }) => {
          const expected = role === 'admin' ? target : publicProfile(target);
          await list(actors[role], { search }).expect(200, [expected]);
        },
      );

      it(`возвращает ${role} пустой массив без совпадений`, async () => {
        await list(actors[role], { search: 'NoSuchNorthgateMember' }).expect(
          200,
          [],
        );
      });

      it(`возвращает ${role} 422 для неверного isActive`, async () => {
        await list(actors[role], { isActive: 'not-boolean' }).expect(
          422,
          invalid({
            isActive: 'Validation failed (boolean string is expected)',
          }),
        );
      });
    }

    const sameDate = [
      prepareProfile('ordered_one', { name: 'Sort_Ties' }),
      prepareProfile('ordered_two', { name: 'Sort_Ties' }),
    ];

    it('при одинаковой дате создания упорядочивает профили по ID', async () => {
      await list(actors.admin, { search: 'sort_ties' }).expect(
        200,
        sameDate.toSorted((a, b) => a.id.localeCompare(b.id)),
      );
    });

    it.each(['%', 'north_ate'])(
      'ищет подстроку %j буквально',
      async (search) => {
        await list(actors.admin, { search }).expect(200, []);
      },
    );

    it.each<{
      query: Record<string, string | string[]>;
      violations: Record<string, string>;
    }>([
      {
        query: { search: '   ' },
        violations: { search: 'Строка поиска не может быть пустой' },
      },
      {
        query: { search: ['a', 'b'] },
        violations: { search: 'search must be a string' },
      },
      {
        query: { role: ['ADMIN', 'USER'] },
        violations: {
          role: 'role must be one of the following values: ADMIN, USER, GUEST',
        },
      },
      {
        query: { role: 'UNKNOWN' },
        violations: {
          role: 'role must be one of the following values: ADMIN, USER, GUEST',
        },
      },
      {
        query: { isActive: ['false', 'true'] },
        violations: {
          isActive: 'Validation failed (boolean string is expected)',
        },
      },
      {
        query: { email: 'mail', q: 'a' },
        violations: {
          email: 'property email should not exist',
          q: 'property q should not exist',
        },
      },
    ])(
      'отклоняет неверные или повторные параметры $query',
      async ({ query, violations }) => {
        await request(api.server)
          .get('/users')
          .auth(actors.admin.token, { type: 'bearer' })
          .query(query)
          .expect(422, invalid(violations));
      },
    );

    it('проверяет наличие токена до разбора isActive', async () => {
      await request(api.server).get('/users?isActive=bad').expect(401, noToken);
    });
  });

  describe('PATCH /users/:identifier', () => {
    checksUpdateRollback('profile_commit_failure', (id) =>
      edit(id, { name: 'Новое имя' }),
    );
    const unauthorized = prepareProfile('edit_unauthorized');
    const invalidStored = prepareProfile('old-username');
    const recipient = prepareProfile('login_recipient');
    const loginOnly = prepareProfile('login_only', { email: null });
    const emailOnly = prepareProfile(null, {
      name: 'Смена входа',
      email: 'replace_login@profiles.dev',
    });
    const unchanged = prepareProfile('unchanged');
    const otherGuest = prepareProfile('separate_visitor', {
      role: UserRole.GUEST,
    });
    const withOldEmail = prepareProfile('Self.Login@Legacy.dev', {
      email: null,
    });
    requiresSession(() =>
      request(api.server)
        .patch(`/users/${unauthorized.id}`)
        .send({ name: 'Без входа' }),
    );

    it.each([
      prepareProfile('guest_denied_active'),
      prepareProfile('guest_denied_inactive', { isActive: false }),
    ])(
      'отказывает гостю до валидации полей профиля $username',
      async (target) => {
        await edit(target.id, { role: UserRole.ADMIN }, actors.guest).expect(
          403,
          cannotEdit,
        );
        await profile(target.id).expect(200, target);
      },
    );

    it.each(missing)(
      'отказывает гостю до поиска профиля %s',
      async (identifier) => {
        await edit(identifier, { name: 'Подмена' }, actors.guest).expect(
          403,
          cannotEdit,
        );
      },
    );

    it.each([
      {
        role: 'guest',
        target: prepareProfile('multipart_guest'),
        expected: cannotEdit,
      },
      {
        role: 'user',
        target: prepareProfile('multipart_user'),
        expected: error(415, 'Ожидается application/json'),
      },
      {
        role: 'admin',
        target: prepareProfile('multipart_admin'),
        expected: error(415, 'Ожидается application/json'),
      },
    ] as const)(
      'проверяет допуск $role до типа тела профиля',
      async ({ role, target, expected }) => {
        await request(api.server)
          .patch(`/users/${target.id}`)
          .auth(actors[role].token, { type: 'bearer' })
          .field('name', 'Новое имя')
          .expect(expected.status, expected);
        await profile(target.id).expect(200, target);
      },
    );

    const arrayTarget = prepareProfile('array_target');
    it('отклоняет массив вместо объекта PATCH', async () => {
      await edit(arrayTarget.id, []).expect(422);
      await profile(arrayTarget.id).expect(200, arrayTarget);
    });

    const invalidJson = prepareProfile('invalid_json');
    it('возвращает 400 при ошибке разбора JSON без изменения профиля', async () => {
      const response = await request(api.server)
        .patch(`/users/${invalidJson.id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .type('json')
        .send('{"name":')
        .expect(400);
      expect(response.body).toStrictEqual({
        status: 400,
        message: expect.stringMatching(/\S/) as unknown,
        violations: {},
      });
      await profile(invalidJson.id).expect(200, invalidJson);
    });

    const forgedAccess = prepareProfile('edit_forged_access');
    it('отклоняет попытку передать права редактирования в теле PATCH', async () => {
      await edit(
        forgedAccess.id,
        {
          name: 'Подмена',
          editScope: 'any',
          usersAccess: { actorId: forgedAccess.id, editScope: 'any' },
        },
        actors.user,
      ).expect(
        422,
        invalid({
          editScope: 'property editScope should not exist',
          usersAccess: 'property usersAccess should not exist',
        }),
      );
      await profile(forgedAccess.id).expect(200, forgedAccess);
    });

    const forgedOwner = prepareProfile('edit_forged_owner');
    it('не разрешает редактировать чужой профиль по правам из строки запроса', async () => {
      await edit(forgedOwner.username, { name: 'Подмена' }, actors.user)
        .query({ actorId: forgedOwner.id, editScope: 'any' })
        .expect(403, cannotEdit);
      await profile(forgedOwner.id).expect(200, forgedOwner);
    });

    const forbiddenFields = prepareProfile('forbidden_fields');
    it('отклоняет два служебных поля без частичного изменения профиля', async () => {
      await edit(forbiddenFields.id, {
        name: 'Подмена',
        passwordHash: 'secret',
        role: UserRole.GUEST,
      }).expect(
        422,
        invalid({
          passwordHash: 'property passwordHash should not exist',
          role: 'property role should not exist',
        }),
      );
      await profile(forbiddenFields.id).expect(200, forbiddenFields);
    });

    it('отказывает без сессии до проверки тела и сохраняет профиль', async () => {
      await request(api.server)
        .patch(`/users/${unauthorized.id}`)
        .send({ role: 'OWNER', password: 'bad' })
        .expect(401, noToken);
      await profile(unauthorized.id).expect(200, unauthorized);
    });

    for (const by of identifiers) {
      for (const role of ['user', 'admin'] as const) {
        it(`сохраняет новое имя владельца ${role} по ${by} с прежними идентификаторами`, async () => {
          const self = editors.self[by][role];
          const before = await read(self.id);
          const response = await edit(
            identify(self, by),
            { name: '  Новое имя  ' },
            self,
          );
          await expectSaved(response, before, { name: 'Новое имя' });
        });
      }

      const target = prepareProfile(`edit_active_${by}`);
      const hidden = prepareProfile(`edit_inactive_${by}`, { isActive: false });

      it(`сохраняет несколько полей активного профиля по ${by} для администратора`, async () => {
        const changes = {
          name: 'Новый профиль',
          email: `patched_${by}@test.dev`,
        };
        const response = await edit(identify(target, by), changes);
        await expectSaved(response, target, changes);
        expect(
          Date.parse((response.body as Profile).updatedAt),
        ).toBeGreaterThan(Date.parse(target.updatedAt));
      });

      it(`позволяет администратору изменить неактивный профиль по ${by}`, async () => {
        const changes = { name: 'Изменён без активации' };
        await expectSaved(
          await edit(identify(hidden, by), changes),
          hidden,
          changes,
        );
      });

      it(`запрещает общему гостю менять свой профиль по ${by}`, async () => {
        const guest = actors.guest;
        const before = await read(guest.id);
        await edit(identify(guest, by), { name: 'Чужое имя' }, guest).expect(
          403,
          cannotEdit,
        );
        await profile(guest.id).expect(200, before);
      });

      it(`запрещает администратору менять общий гостевой профиль по ${by}`, async () => {
        const before = await read(actors.guest.id);
        await edit(identify(actors.guest, by), { name: 'Новое имя' }).expect(
          409,
          error(409, 'Cannot edit guest account'),
        );
        await profile(actors.guest.id).expect(200, before);
      });

      for (const role of readers) {
        it(`запрещает ${role} менять чужой активный профиль по ${by}`, async () => {
          await edit(
            identify(active, by),
            { name: 'Чужое имя' },
            actors[role],
          ).expect(403, cannotEdit);
          await profile(active.id).expect(200, active);
        });

        it(`скрывает неактивный профиль при попытке изменения от ${role} по ${by}`, async () => {
          await edit(
            identify(inactive, by),
            { name: 'Чужое имя' },
            actors[role],
          ).expect(
            role === 'guest' ? 403 : 404,
            role === 'guest' ? cannotEdit : notFound,
          );
          await profile(inactive.id).expect(200, inactive);
        });
      }
    }

    it('сохраняет новый регистр логина и почты личного аккаунта с ролью GUEST', async () => {
      const changes = {
        username: 'Separate_Visitor',
        email: 'Separate_Visitor@Profiles.dev',
      };
      const response = await edit(otherGuest.id, changes);
      await expectSaved(response, otherGuest, changes);
      const byPreviousCase = await profile(otherGuest.username).expect(200);
      expect(byPreviousCase.body).toStrictEqual(response.body);
    });

    it('отказывает владельцу личного аккаунта с ролью GUEST', async () => {
      const before = await read(personalGuest.id);
      await edit(personalGuest.id, { name: 'Изменение' }, personalGuest).expect(
        403,
        cannotEdit,
      );
      await profile(personalGuest.id).expect(200, before);
    });

    it('запрещает пользователю даже пустой PATCH чужого профиля', async () => {
      await edit(otherAdmin.id, {}, actors.user).expect(403, cannotEdit);
      await profile(otherAdmin.id).expect(200, otherAdmin);
    });

    it('запрещает пользователю менять профиль администратора', async () => {
      await edit(otherAdmin.id, { name: 'Новое имя' }, actors.user).expect(
        403,
        cannotEdit,
      );
      await profile(otherAdmin.id).expect(200, otherAdmin);
    });

    for (const role of ['user', 'admin'] as const) {
      it.each(missing)(
        `возвращает ${role} 404 при изменении отсутствующего профиля %s`,
        async (id) => {
          await edit(id, { name: 'Имя' }, actors[role]).expect(404, notFound);
        },
      );

      it.each([UserRole.USER, UserRole.ADMIN, null, 'OWNER'])(
        `отклоняет поле role со значением %p от ${role} до проверки профиля и прав`,
        async (value) => {
          const editor = actors[role];
          const before = await read(editor.id);
          for (const id of [editor.id, active.id, inactive.id, MISSING_ID]) {
            await edit(id, { role: value }, editor).expect(
              422,
              unexpectedField('role'),
            );
          }
          await profile(editor.id).expect(200, before);
          await profile(active.id).expect(200, active);
          await profile(inactive.id).expect(200, inactive);
        },
      );
    }

    it.each([
      ['password', 'new-password'],
      ['passwordHash', 'value'],
      ['isActive', false],
      ['id', MISSING_ID],
      ['createdAt', '2000-01-01'],
      ['unknown', true],
    ] as const)(
      'отклоняет поле %s владельца без частичного изменения имени',
      async (field, value) => {
        const { owner } = editors;
        const before = await read(owner.id);
        await edit(
          owner.id,
          { name: 'Не сохранить', [field]: value },
          owner,
        ).expect(422, unexpectedField(field));
        await profile(owner.id).expect(200, before);
      },
    );

    it('отклоняет попытку администратора сменить активность через профиль', async () => {
      await edit(active.id, { isActive: false }).expect(
        422,
        unexpectedField('isActive'),
      );
      await profile(active.id).expect(200, active);
    });

    it.each([
      { field: 'name', value: null },
      { field: 'name', value: 42 },
      { field: 'username', value: 42 },
      { field: 'username', value: [] },
      { field: 'email', value: 42 },
      { field: 'email', value: true },
    ])(
      'требует строку для $field при значении $value',
      async ({ field, value }) => {
        await edit(active.id, { [field]: value }).expect(
          422,
          invalid({ [field]: `${field} must be a string` }),
        );
        await profile(active.id).expect(200, active);
      },
    );

    const longName = '🌱'.repeat(255);
    const longUsername = `Patch_${'y'.repeat(43)}8`;

    it.each([
      {
        target: prepareProfile('short_name'),
        field: 'name',
        value: 'Я',
        length: 1,
      },
      {
        target: prepareProfile('long_name'),
        field: 'name',
        value: longName,
        length: 255,
      },
      {
        target: prepareProfile('short_login'),
        field: 'username',
        value: 'z',
        length: 1,
      },
      {
        target: prepareProfile('long_login'),
        field: 'username',
        value: longUsername,
        length: 50,
      },
    ])(
      'принимает $field длиной $length после удаления пробелов',
      async ({ target, field, value }) => {
        const response = await edit(target.id, { [field]: `  ${value}  ` });
        await expectSaved(response, target, { [field]: value });
      },
    );

    it.each([
      ['пустое', '', 'Name is required'],
      ['из пробелов', '   ', 'Name is required'],
      ['длиной 256', 'n'.repeat(256), 'Name must be at most 255 characters'],
    ])('отклоняет имя %s', async (_title, name, message) => {
      await edit(active.id, { name }).expect(422, invalid({ name: message }));
      await profile(active.id).expect(200, active);
    });

    it.each([
      'p'.repeat(51),
      'with-hyphen',
      'with space',
      'dot.name',
      'кириллица',
      'at@sign.dev',
      'invalid-user!',
    ])(
      'не сохраняет новое имя при недопустимом логине %s',
      async (username) => {
        await edit(active.id, { name: 'Частичное изменение', username }).expect(
          422,
          invalid({ username: usernameFormat }),
        );
        await profile(active.id).expect(200, active);
      },
    );

    it.each([
      'not-an-email',
      'missing@tld',
      'two@@test.dev',
      'inner space@test.dev',
    ])('отклоняет неверный адрес %s', async (email) => {
      await edit(active.id, { email }).expect(
        422,
        invalid({ email: emailFormat }),
      );
      await profile(active.id).expect(200, active);
    });

    it('возвращает все нарушения итогового профиля с первым сообщением', async () => {
      await edit(active.id, {
        email: 'bad',
        username: 'bad-name',
        name: ' ',
      }).expect(
        422,
        invalid({
          name: 'Name is required',
          username: usernameFormat,
          email: emailFormat,
        }),
      );
      await profile(active.id).expect(200, active);
    });

    it('обрезает пробелы в почте владельца до проверки адреса', async () => {
      const { emailOwner } = editors;
      const before = await read(emailOwner.id);
      const response = await edit(
        emailOwner.id,
        { email: '  Patched.Email@Test.dev  ' },
        emailOwner,
      );
      await expectSaved(response, before, { email: 'Patched.Email@Test.dev' });
    });

    it('отклоняет почту из пробелов без удаления адреса владельца', async () => {
      const { blankEmailOwner } = editors;
      const before = await read(blankEmailOwner.id);
      const response = await edit(
        blankEmailOwner.id,
        { email: '   ' },
        blankEmailOwner,
      );
      expect(response.status).toBe(422);
      expect(response.body).toStrictEqual(invalid({ email: emailFormat }));
      await profile(blankEmailOwner.id).expect(200, before);
    });

    it.each([
      { target: prepareProfile('clear_login'), field: 'username', value: null },
      { target: prepareProfile('clear_mail'), field: 'email', value: null },
    ])(
      'очищает только $field при значении $value',
      async ({ target, field, value }) => {
        await expectSaved(await edit(target.id, { [field]: value }), target, {
          [field]: null,
        });
      },
    );

    it.each([
      {
        target: loginOnly,
        changes: { username: null, email: 'new_login@profiles.dev' },
        field: 'email',
      },
      {
        target: emailOnly,
        changes: { username: 'replacement_login', email: null },
        field: 'username',
      },
    ])(
      'позволяет заменить единственный способ входа на $field за один запрос',
      async ({ target, changes }) => {
        await expectSaved(await edit(target.id, changes), target, changes);
      },
    );

    it('не удаляет последнюю почту при отсутствии логина', async () => {
      await edit(withoutLogin.id, { email: null }).expect(422, noIdentifier);
      await profile(withoutLogin.id).expect(200, withoutLogin);
    });

    it.each([
      {
        target: prepareProfile('blank_username'),
        field: 'username',
        value: '  ',
        message: usernameFormat,
      },
      {
        target: prepareProfile('empty_username'),
        field: 'username',
        value: '',
        message: usernameFormat,
      },
      {
        target: prepareProfile('empty_email'),
        field: 'email',
        value: '',
        message: emailFormat,
      },
    ])(
      'не очищает $field пустой строкой $value',
      async ({ target, field, value, message }) => {
        await edit(target.id, { [field]: value }).expect(
          422,
          invalid({ [field]: message }),
        );
        await profile(target.id).expect(200, target);
      },
    );

    it('не удаляет последний логин владельца без почты', async () => {
      const before = await read(noEmail.id);
      await edit(noEmail.id, { username: null }, noEmail).expect(
        422,
        noIdentifier,
      );
      await profile(noEmail.id).expect(200, before);
    });

    for (const editor of ['владелец', 'администратор']) {
      const byOwner = editor === 'владелец';

      it.each([
        { body: { username: null, email: null }, expected: noIdentifier },
        {
          body: { username: null, email: '  ' },
          expected: invalid({ email: emailFormat }),
        },
        {
          body: { username: ' ', email: '' },
          expected: invalid({ username: usernameFormat, email: emailFormat }),
        },
      ])(
        `сохраняет оба идентификатора, если ${editor} пытается очистить их через $body`,
        async ({ body, expected }) => {
          const { owner } = editors;
          const before = await read(owner.id);
          await edit(owner.id, body, byOwner ? owner : actors.admin).expect(
            422,
            expected,
          );
          await profile(owner.id).expect(200, before);
        },
      );

      it.each([
        { field: 'username', value: 'BirchLake', message: usernameTaken },
        { field: 'username', value: '  BIRCHLAKE  ', message: usernameTaken },
        {
          field: 'email',
          value: 'Secret.Mail@PRIVATE.dev',
          message: emailTaken,
        },
        {
          field: 'email',
          value: 'legacy.login@archive.DEV',
          message: emailTaken,
        },
        { field: 'username', value: 'dormant', message: usernameTaken },
      ])(
        `возвращает 422 без изменения имени, если ${editor} занимает чужой $field ($value)`,
        async ({ field, value, message }) => {
          const { owner } = editors;
          const before = await read(owner.id);
          await edit(
            owner.id,
            { name: 'Занято', [field]: value },
            byOwner ? owner : actors.admin,
          ).expect(422, invalid({ [field]: message }));
          await profile(owner.id).expect(200, before);
        },
      );

      it.each([{}, { name: 'Только имя' }])(
        `проверяет прежний неверный логин, когда ${editor} отправляет %j`,
        async (body) => {
          const { legacyOwner } = editors;
          const target = byOwner ? legacyOwner : invalidStored;
          const before = await read(target.id);
          await edit(
            target.id,
            body,
            byOwner ? legacyOwner : actors.admin,
          ).expect(422, invalid({ username: usernameFormat }));
          await profile(target.id).expect(200, before);
        },
      );

      it.each(['пустой', 'с прежними значениями после обрезки пробелов'])(
        `сохраняет updatedAt, когда ${editor} отправляет PATCH %s`,
        async (kind) => {
          const { owner } = editors;
          const target = byOwner ? owner : unchanged;
          const before = await read(target.id);
          const body =
            kind === 'пустой'
              ? {}
              : {
                  name: ` ${target.name} `,
                  username: ` ${target.username} `,
                  email: ` ${target.email} `,
                };
          await edit(target.id, body, byOwner ? owner : actors.admin).expect(
            200,
            before,
          );
          await profile(target.id).expect(200, before);
        },
      );
    }

    it('сообщает об обоих занятых идентификаторах без частичного изменения', async () => {
      await edit(unchanged.id, {
        username: 'BIRCHLAKE',
        email: 'DORMANT@PROFILES.DEV',
        name: 'Не сохранить',
      }).expect(422, invalid({ username: usernameTaken, email: emailTaken }));
      await profile(unchanged.id).expect(200, unchanged);
    });

    it('сохраняет изменение только регистра собственного логина', async () => {
      const { caseOwner } = editors;
      const before = await read(caseOwner.id);
      const response = await edit(
        caseOwner.id,
        { username: 'Case_Owner' },
        caseOwner,
      );
      await expectSaved(response, before, { username: 'Case_Owner' });
    });

    it.each([
      { target: prepareProfile('legacy-fixed'), username: 'legacy_fixed' },
      { target: prepareProfile('legacy-cleared'), username: null },
    ])(
      'позволяет исправить прежний логин на $username вместе с именем',
      async ({ target, username }) => {
        const changes = { name: 'Исправлено', username };
        await expectSaved(await edit(target.id, changes), target, changes);
      },
    );

    it('позволяет перенести собственный старый логин в поле email', async () => {
      const changes = {
        username: 'self_login',
        email: 'self.login@legacy.dev',
      };
      await expectSaved(
        await edit(withOldEmail.id, changes),
        withOldEmail,
        changes,
      );
    });

    it('сохраняет привязку старого токена к владельцу при передаче логина другому аккаунту', async () => {
      const { renamed } = editors;
      await edit('former_login', { username: 'new_login' }, renamed).expect(
        200,
      );
      const transfer = await edit(recipient.id, {
        username: 'former_login',
      }).expect(200);

      await edit('former_login', { name: 'Другой владелец' }, renamed).expect(
        403,
        cannotEdit,
      );
      const response = await profile('new_login', renamed).expect(200);
      expect(response.body).toStrictEqual({
        ...ownProfile(renamed),
        username: 'new_login',
      });
      expect(transfer.body).toStrictEqual({
        ...recipient,
        username: 'former_login',
        updatedAt: instant,
      });
      const current = await profile('former_login').expect(200);
      expect(current.body).toStrictEqual(transfer.body);
    });

    it('запрещает редактирование со старым токеном после понижения владельца до GUEST', async () => {
      const { demoted } = editors;
      await edit(demoted.id, { name: 'До понижения' }, demoted).expect(200);
      await changeRole(demoted.id, UserRole.GUEST).expect(200);
      await edit(demoted.id, { name: 'После понижения' }, demoted).expect(
        403,
        cannotEdit,
      );
      expect(await read(demoted.id)).toStrictEqual({
        ...ownProfile(demoted),
        name: 'До понижения',
        role: UserRole.GUEST,
      });
    });

    it('возвращает 401 владельцу со старым токеном после деактивации и сохраняет имя', async () => {
      const { disabled } = editors;
      await edit(disabled.id, { name: 'До отключения' }, disabled).expect(200);
      await deactivate(disabled.id).expect(200);
      await edit(disabled.id, { name: 'После отключения' }, disabled).expect(
        401,
        inactiveToken,
      );
      expect(await read(disabled.id)).toStrictEqual({
        ...ownProfile(disabled),
        name: 'До отключения',
        isActive: false,
      });
    });

    const parallelFields = prepareProfile('parallel_fields');
    const parallelIdentifiers = prepareProfile('parallel_identifiers');
    const parallelRole = prepareProfile('parallel_role');
    const parallelActivity = prepareProfile('parallel_activity');

    async function expectBothChanges(
      target: Profile,
      first: { send: request.Test; changes: Changes },
      second: { send: request.Test; changes: Changes },
    ) {
      const [a, b] = await Promise.all([first.send, second.send]);
      expect([a.status, b.status]).toStrictEqual([200, 200]);
      const saved = await read(target.id);
      const base = { ...target, updatedAt: instant };
      expect(saved).toStrictEqual({
        ...base,
        ...first.changes,
        ...second.changes,
      });
      expect([
        [{ ...base, ...first.changes }, saved],
        [saved, { ...base, ...second.changes }],
      ]).toContainEqual([a.body, b.body]);
    }

    it('сохраняет и имя, и почту при одновременных запросах', async () => {
      const name = { name: 'Параллельное изменение' };
      const email = { email: 'parallel@test.dev' };
      await expectBothChanges(
        parallelFields,
        { send: edit(parallelFields.id, name), changes: name },
        { send: edit(parallelFields.id, email), changes: email },
      );
    });

    it('сохраняет и имя, и роль при одновременных запросах', async () => {
      const name = { name: 'Новая роль' };
      await expectBothChanges(
        parallelRole,
        { send: edit(parallelRole.id, name), changes: name },
        {
          send: changeRole(parallelRole.id, UserRole.GUEST),
          changes: { role: UserRole.GUEST },
        },
      );
    });

    it('сохраняет и имя, и деактивацию при одновременных запросах', async () => {
      const name = { name: 'Отключённый' };
      await expectBothChanges(
        parallelActivity,
        { send: edit(parallelActivity.id, name), changes: name },
        { send: deactivate(parallelActivity.id), changes: { isActive: false } },
      );
    });

    function orderByStatus<T extends { response: request.Response }>(
      pair: [T, T],
    ): [T, T] {
      return pair.sort((a, b) => a.response.status - b.response.status);
    }

    it('сохраняет один идентификатор при одновременной очистке логина и почты', async () => {
      const target = parallelIdentifiers;
      const [username, email] = await Promise.all([
        edit(target.id, { username: null }),
        edit(target.id, { email: null }),
      ]);
      const [saved, rejected] = orderByStatus([
        { response: username, changes: { username: null } },
        { response: email, changes: { email: null } },
      ]);

      expect(rejected.response.status).toBe(422);
      expect(rejected.response.body).toStrictEqual(noIdentifier);
      await expectSaved(saved.response, target, saved.changes);
    });

    for (const { field, value, message } of [
      { field: 'username', value: 'Shared_Login', message: usernameTaken },
      { field: 'email', value: 'Shared.Mail@Test.dev', message: emailTaken },
    ] as const) {
      const other = prepareProfile(`claim_other_${field}`);

      it(`позволяет занять ${field} только одному из двух пользователей без учёта регистра`, async () => {
        const claimant = editors.claimants[field];
        const ownerBefore = await read(claimant.id);
        const ownerChange = { name: 'Изменено владельцем', [field]: value };
        const adminChange = {
          name: 'Изменено администратором',
          [field]: value.toLowerCase(),
        };
        const [own, admin] = await Promise.all([
          edit(claimant.id, ownerChange, claimant),
          edit(other.id, adminChange),
        ]);
        const [saved, rejected] = orderByStatus([
          { response: own, before: ownerBefore, changes: ownerChange },
          { response: admin, before: other, changes: adminChange },
        ]);

        expect(rejected.response.status).toBe(422);
        expect(rejected.response.body).toStrictEqual(
          invalid({ [field]: message }),
        );
        await profile(rejected.before.id).expect(200, rejected.before);
        await expectSaved(saved.response, saved.before, saved.changes);
      });
    }

    for (const editor of ['owner', 'admin'] as const) {
      const author = editor === 'owner' ? 'владельца' : 'администратора';
      it(`согласует правку имени от ${author} с одновременной сменой логина`, async () => {
        const target = editors.renaming[editor];
        const oldUsername = identify(target, 'username');
        const before = await read(target.id);
        const username = `${oldUsername}_new`;
        const name = 'Изменено по логину';
        const [edited, renamed] = await Promise.all([
          edit(
            oldUsername,
            { name },
            editor === 'owner' ? target : actors.admin,
          ),
          edit(target.id, { username }),
        ]);
        expect(renamed.status).toBe(200);
        const saved = await read(target.id);
        const changedLogin = { ...before, username, updatedAt: instant };
        const changedName = { ...before, name, updatedAt: instant };
        const both = { ...changedName, username };

        // Если сервер уже нашёл ID по прежнему логину, он может записать имя и после смены логина.
        expect([
          { status: 200, edit: changedName, rename: both, saved: both },
          { status: 200, edit: both, rename: changedLogin, saved: both },
          {
            status: 404,
            edit: notFound,
            rename: changedLogin,
            saved: changedLogin,
          },
        ]).toContainEqual({
          status: edited.status,
          edit: edited.body as Profile | typeof notFound,
          rename: renamed.body as Profile,
          saved,
        });
        await profile(oldUsername).expect(404, notFound);
        await profile(username).expect(200, saved);
      });
    }
  });

  function requiresAdmin(
    target: Profile,
    send: (identifier: string) => request.Test,
  ) {
    requiresSession(() => send(target.id));

    it.each(readers)(
      'возвращает 403 для %s и сохраняет чужой профиль',
      async (role) => {
        await send(target.id)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(403, adminRequired);
        await profile(target.id).expect(200, target);
      },
    );

    it.each(readers)(
      'возвращает 403 для %s при обращении к своему аккаунту',
      async (role) => {
        const actor = actors[role];
        const before = await read(actor.id);
        await send(actor.id)
          .auth(actor.token, { type: 'bearer' })
          .expect(403, adminRequired);
        await profile(actor.id).expect(200, before);
      },
    );

    it.each(readers)(
      'возвращает 403 для %s до поиска отсутствующего аккаунта',
      async (role) => {
        await send(MISSING_ID)
          .auth(actors[role].token, { type: 'bearer' })
          .expect(403, adminRequired);
      },
    );

    it.each(missing)(
      'возвращает администратору 404 для отсутствующего профиля %s',
      async (identifier) => {
        await send(identifier)
          .auth(actors.admin.token, { type: 'bearer' })
          .expect(404, notFound);
      },
    );
  }

  describe('PATCH /users/:identifier/role', () => {
    checksUpdateRollback('role_commit_failure', (id) =>
      changeRole(id, UserRole.ADMIN),
    );
    const roleTarget = prepareProfile('role_target');
    const invalidRole = invalid({
      role: 'role must be one of the following values: ADMIN, USER, GUEST',
    });
    const invalidStored = prepareProfile('old-role-target');
    const fixed = prepareProfile('fix-role-target');
    const promotedEdit = prepareProfile('promoted_edit');
    requiresAdmin(roleTarget, (id) =>
      request(api.server)
        .patch(`/users/${id}/role`)
        .send({ role: UserRole.ADMIN }),
    );

    it.each([
      {
        target: prepareProfile('role_by_uuid'),
        by: 'UUID',
        role: UserRole.ADMIN,
      },
      {
        target: prepareProfile('role_by_login', { role: UserRole.ADMIN }),
        by: 'username',
        role: UserRole.GUEST,
      },
      {
        target: prepareProfile('role_visitor', { role: UserRole.GUEST }),
        by: 'UUID',
        role: UserRole.USER,
      },
      {
        target: prepareProfile('role_inactive', { isActive: false }),
        by: 'username',
        role: UserRole.ADMIN,
      },
    ] as const)(
      'меняет роль $target.username на $role по $by без изменения активности',
      async ({ target, by, role }) => {
        await expectSaved(
          await changeRole(identify(target, by), role),
          target,
          { role },
        );
      },
    );

    it.each([
      { role: 'guest', expected: adminRequired },
      { role: 'user', expected: adminRequired },
      { role: 'admin', expected: error(415, 'Ожидается application/json') },
    ] as const)(
      'проверяет допуск $role до типа тела смены роли',
      async ({ role, expected }) => {
        await request(api.server)
          .patch(`/users/${roleTarget.id}/role`)
          .auth(actors[role].token, { type: 'bearer' })
          .field('role', UserRole.ADMIN)
          .expect(expected.status, expected);
        await profile(roleTarget.id).expect(200, roleTarget);
      },
    );

    it('сохраняет updatedAt при повторной установке той же роли', async () => {
      await changeRole(roleTarget.id, roleTarget.role).expect(200, roleTarget);
      await profile(roleTarget.id).expect(200, roleTarget);
    });

    it.each(identifiers)(
      'запрещает администратору сменить роль общего гостя по %s',
      async (by) => {
        const before = await read(actors.guest.id);
        await changeRole(identify(actors.guest, by), UserRole.USER).expect(
          409,
          error(409, 'Cannot change guest account role'),
        );
        await profile(actors.guest.id).expect(200, before);
      },
    );

    it.each([
      {},
      { role: null },
      { role: 'INVALID' },
      { role: 'admin' },
      { role: [] },
    ])('отклоняет запрос с неверной ролью %j', async (body) => {
      await request(api.server)
        .patch(`/users/${roleTarget.id}/role`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send(body)
        .expect(422, invalidRole);
      await profile(roleTarget.id).expect(200, roleTarget);
    });

    it('отклоняет постороннее поле без смены роли', async () => {
      await request(api.server)
        .patch(`/users/${roleTarget.id}/role`)
        .auth(actors.admin.token, { type: 'bearer' })
        .send({ role: UserRole.ADMIN, isActive: false })
        .expect(422, unexpectedField('isActive'));
      await profile(roleTarget.id).expect(200, roleTarget);
    });

    it.each(readers)(
      'проверяет права %s на смену роли до валидации полей',
      async (role) => {
        await request(api.server)
          .patch(`/users/${roleTarget.id}/role`)
          .auth(actors[role].token, { type: 'bearer' })
          .send({ role: 'UNKNOWN' })
          .expect(403, adminRequired);
        await profile(roleTarget.id).expect(200, roleTarget);
      },
    );

    it('сохраняет прежнюю роль при некорректном логине', async () => {
      await changeRole(invalidStored.id, UserRole.GUEST).expect(
        422,
        invalid({ username: usernameFormat }),
      );
      await profile(invalidStored.id).expect(200, invalidStored);
    });

    it('разрешает сменить роль после исправления прежнего логина', async () => {
      await edit(fixed.id, { username: 'fixed_role' }).expect(200);
      const before = await read(fixed.id);
      await expectSaved(
        await changeRole('fixed_role', UserRole.GUEST),
        before,
        { role: UserRole.GUEST },
      );
    });

    it('применяет повышение и понижение к редактированию чужого профиля с тем же токеном', async () => {
      const { changing } = roleActors;
      await edit(promotedEdit.id, { name: 'До повышения' }, changing).expect(
        403,
        cannotEdit,
      );
      await changeRole(changing.id, UserRole.ADMIN).expect(200);
      const changes = { name: 'После повышения' };
      await expectSaved(
        await edit(promotedEdit.id, changes, changing),
        promotedEdit,
        changes,
      );
      await changeRole(changing.id, UserRole.USER).expect(200);
      await edit(promotedEdit.id, { name: 'После понижения' }, changing).expect(
        403,
        cannotEdit,
      );
      expect(await read(promotedEdit.id)).toStrictEqual({
        ...promotedEdit,
        ...changes,
        updatedAt: instant,
      });
    });

    it('скрывает чужую почту сразу после понижения администратора со старым токеном', async () => {
      const { demoted } = roleActors;
      await profile(active.id, demoted).expect(200, active);
      await changeRole(demoted.id, UserRole.USER).expect(200);
      await profile(active.id, demoted).expect(200, publicProfile(active));
      await list(demoted, { search: 'mail@priv' }).expect(200, []);
      await list(demoted, { search: 'BirchLake' }).expect(200, [
        publicProfile(active),
      ]);
    });

    it('скрывает неактивный профиль сразу после понижения администратора со старым токеном', async () => {
      const { formerAdmin } = roleActors;
      await profile(inactive.id, formerAdmin).expect(200, inactive);
      await changeRole(formerAdmin.id, UserRole.USER).expect(200);
      for (const by of identifiers) {
        await profile(identify(inactive, by), formerAdmin).expect(
          404,
          notFound,
        );
      }
      await list(formerAdmin, {
        search: 'Northgate Hidden',
        isActive: false,
      }).expect(200, []);
    });

    const managed = prepareProfile('management_target');
    it('закрывает удаление сразу после понижения администратора с прежним токеном', async () => {
      const { formerManager } = roleActors;
      await summary(managed.id, formerManager).expect(200, emptySummary);
      await changeRole(formerManager.id, UserRole.USER).expect(200);
      await summary(managed.id, formerManager).expect(403, adminRequired);
      await remove(managed.id, formerManager)
        .query({ canManageAccounts: true })
        .expect(403, adminRequired);
      await profile(managed.id).expect(200, managed);
    });

    it('разрешает администратору понизить себя и сразу отказывает в обратном повышении', async () => {
      const { self } = roleActors;
      const before = await read(self.id);
      await expectSaved(
        await changeRole(self.id, UserRole.USER, self),
        before,
        { role: UserRole.USER },
      );
      await changeRole(self.id, UserRole.ADMIN, self).expect(
        403,
        adminRequired,
      );
      expect(await read(self.id)).toStrictEqual({
        ...before,
        role: UserRole.USER,
        updatedAt: instant,
      });
    });
  });

  describe('PATCH /users/:identifier/deactivate', () => {
    checksUpdateRollback('deactivate_commit_failure', (id) => deactivate(id));
    const target = prepareProfile('deactivation');
    const invalidStored = prepareProfile('legacy-inactive');
    const fixed = prepareProfile('fix-deactivation');
    const alreadyDisabled = prepareProfile('already_disabled', {
      isActive: false,
    });
    requiresAdmin(target, (id) =>
      request(api.server).patch(`/users/${id}/deactivate`),
    );

    it.each([
      { user: prepareProfile('disable_id'), by: 'UUID' },
      { user: prepareProfile('disable_name'), by: 'username' },
    ] as const)(
      'деактивирует аккаунт по $by с сохранением остальных полей',
      async ({ user, by }) => {
        await expectSaved(await deactivate(identify(user, by)), user, {
          isActive: false,
        });
      },
    );

    it.each([
      { role: 'guest', expected: adminRequired },
      { role: 'user', expected: adminRequired },
      { role: 'admin', expected: error(422, 'Тело запроса не допускается') },
    ] as const)(
      'отклоняет тело при деактивации от $role после проверки прав',
      async ({ role, expected }) => {
        await deactivate(target.id, actors[role])
          .send({ isActive: true })
          .expect(expected.status, expected);
        await profile(target.id).expect(200, target);
      },
    );

    it('запрещает администратору деактивировать себя по UUID в верхнем регистре', async () => {
      const before = await read(actors.admin.id);
      await deactivate(actors.admin.id.toUpperCase()).expect(
        409,
        error(409, 'Cannot deactivate self'),
      );
      await profile(actors.admin.id).expect(200, before);
    });

    it('повторно деактивирует неактивный профиль без изменения updatedAt', async () => {
      await deactivate(alreadyDisabled.id).expect(200, alreadyDisabled);
      await profile(alreadyDisabled.id).expect(200, alreadyDisabled);
    });

    it.each(identifiers)(
      'запрещает администратору деактивировать себя по %s',
      async (by) => {
        const before = await read(actors.admin.id);
        await deactivate(identify(actors.admin, by)).expect(
          409,
          error(409, 'Cannot deactivate self'),
        );
        await profile(actors.admin.id).expect(200, before);
      },
    );

    it('сохраняет активность при неверном старом логине', async () => {
      await deactivate(invalidStored.id).expect(
        422,
        invalid({ username: usernameFormat }),
      );
      await profile(invalidStored.id).expect(200, invalidStored);
    });

    it('разрешает деактивацию после исправления прежнего логина', async () => {
      await edit(fixed.id, { username: 'fixed_deactivation' }).expect(200);
      const before = await read(fixed.id);
      await expectSaved(await deactivate(fixed.id), before, {
        isActive: false,
      });
    });

    it('отказывает деактивированному администратору со старым токеном', async () => {
      const { disabled } = activityActors;
      await summary(target.id, disabled).expect(200, emptySummary);
      await deactivate(disabled.id).expect(200);
      await summary(target.id, disabled).expect(401, inactiveToken);
      await list(disabled).expect(401, inactiveToken);
      await deactivate(target.id, disabled).expect(401, inactiveToken);
      await changeRole(target.id, UserRole.ADMIN, disabled).expect(
        401,
        inactiveToken,
      );
      await remove(target.id, disabled).expect(401, inactiveToken);
      await profile(target.id).expect(200, target);
    });

    it('прекращает доступ владельца по старому токену на время деактивации', async () => {
      const { restored } = activityActors;
      const before = await read(restored.id);
      try {
        await deactivate(restored.id).expect(200);
        for (const by of identifiers) {
          await profile(identify(restored, by), restored).expect(
            401,
            inactiveToken,
          );
        }
      } finally {
        await api.db.getRepository(User).update(restored.id, {
          isActive: true,
          updatedAt: new Date(before.updatedAt),
        });
      }
      await profile(restored.id, restored).expect(200, before);
    });

    it('блокирует старый токен и повторный вход общего гостя после деактивации', async () => {
      const guest = actors.guest;
      const before = await read(guest.id);
      try {
        await expectSaved(await deactivate('guest'), before, {
          isActive: false,
        });
        await list(guest).expect(401, inactiveToken);
        await profile('guest', guest).expect(401, inactiveToken);
        await request(api.server)
          .post('/auth/guest')
          .expect(401, error(401, 'User is inactive'));
      } finally {
        await api.db.getRepository(User).update(guest.id, {
          isActive: true,
          updatedAt: new Date(before.updatedAt),
        });
      }
      await profile(guest.id, guest).expect(200, before);
    });
  });

  describe('GET /users/:identifier/deletion-summary', () => {
    const empty = prepareProfile('summary_empty');

    requiresAdmin(populated, (id) =>
      request(api.server).get(`/users/${id}/deletion-summary`),
    );

    it.each(identifiers)(
      'возвращает точные счётчики всех четырёх списков по %s',
      async (by) => {
        await summary(identify(populated, by))
          .expect('Content-Type', /json/)
          .expect(200, fullSummary);
      },
    );

    it('считает только собственные записи неактивного владельца', async () => {
      await summary(partial.id).expect(200, {
        books: 1,
        movies: 0,
        series: 0,
        games: 0,
      });
    });

    it('возвращает нулевые счётчики для пустых списков', async () => {
      await summary(empty.id).expect(200, emptySummary);
    });

    it('возвращает сводку личного аккаунта с ролью GUEST', async () => {
      await summary(summaryVisitor.id).expect(200, {
        ...emptySummary,
        games: 2,
      });
    });

    it.each(identifiers)(
      'отказывает администратору в собственной сводке по %s',
      async (by) => {
        await summary(identify(actors.admin, by)).expect(409, cannotDeleteSelf);
      },
    );

    it.each(identifiers)(
      'отказывает в сводке общего гостевого аккаунта по %s',
      async (by) => {
        await summary(identify(actors.guest, by)).expect(
          409,
          cannotDeleteGuest,
        );
      },
    );
  });

  describe('DELETE /users/:identifier', () => {
    const visitor = prepareProfile('delete_visitor', { role: UserRole.GUEST });
    const removed = prepareProfile('removedprofile');
    const simultaneous = prepareProfile('delete_twice');

    const entries = (userId: string, kind: keyof Catalog) =>
      request(api.server)
        .get(`/user/${userId}/${kind}`)
        .auth(actors.admin.token, { type: 'bearer' });

    requiresAdmin(protectedUser, (id) =>
      request(api.server).delete(`/users/${id}`),
    );

    it('сохраняет профиль и его списки при попытке удаления без токена', async () => {
      await request(api.server)
        .delete(`/users/${protectedUser.id}`)
        .expect(401, noToken);
      await profile(protectedUser.id).expect(200, protectedUser);
      await summary(protectedUser.id).expect(200, fullSummary);
    });

    it.each(identifiers)(
      'запрещает администратору удалить себя по %s',
      async (by) => {
        const before = await read(actors.admin.id);
        await remove(identify(actors.admin, by)).expect(409, cannotDeleteSelf);
        await profile(actors.admin.id).expect(200, before);
      },
    );

    it.each(identifiers)(
      'защищает от удаления общий гостевой аккаунт по %s',
      async (by) => {
        const before = await read(actors.guest.id);
        await remove(identify(actors.guest, by)).expect(409, cannotDeleteGuest);
        await profile(actors.guest.id).expect(200, before);
      },
    );

    it('удаляет личный аккаунт с ролью GUEST с пустым ответом 204', async () => {
      const response = await remove(visitor.id).expect(204, '');
      expect(response.headers).not.toHaveProperty('content-type');
      await profile(visitor.id).expect(404, notFound);
    });

    it.each([
      { user: byId, by: 'UUID' },
      { user: byLogin, by: 'username' },
    ] as const)(
      'удаляет все четыре списка вместе с аккаунтом по $by',
      async ({ user, by }) => {
        await summary(user.id).expect(200, fullSummary);
        for (const kind of kinds) {
          const response = await entries(user.id, kind).expect(200);
          expect(response.body).toHaveLength(fullSummary[kind]);
        }

        await remove(identify(user, by)).expect(204, '');

        await profile(user.id).expect(404, notFound);
        for (const kind of kinds) {
          await entries(user.id, kind).expect(404, notFound);
        }

        // Без владельца ответ 404 скрывает даже оставшиеся записи. Проверяем
        // отсутствие записей через HTTP после восстановления только аккаунта.
        const users = api.db.getRepository(User);
        await users.insert({
          id: user.id,
          name: user.name,
          username: user.username,
          email: user.email,
          passwordHash: '!',
        });
        try {
          for (const kind of kinds) {
            await entries(user.id, kind).expect(200, []);
          }
        } finally {
          await users.delete(user.id);
        }
      },
    );

    it('сохраняет записи другого владельца и все связанные карточки каталога', async () => {
      const before = await Promise.all(
        kinds.map(async (kind) => {
          const response = await entries(survivor.id, kind).expect(200);
          expect(response.body).toHaveLength(1);
          return { kind, response };
        }),
      );

      await remove(withCatalog.id).expect(204, '');

      for (const { kind, response } of before) {
        const after = await entries(survivor.id, kind).expect(200);
        expect(after.body).toStrictEqual(response.body);
        for (const { id, title } of catalog[kind]) {
          const card = await request(api.server)
            .get(`/${kind}/${id}`)
            .auth(actors.admin.token, { type: 'bearer' })
            .expect(200);
          expect(card.body).toMatchObject({ id, title });
        }
      }
    });

    it.each([
      {
        target: rollbackWrite,
        stage: 'удаления записей',
        reference: 'REFERENCES "user_games" ("id")',
        insert:
          'INSERT INTO test_delete_reference SELECT "id" FROM "user_games" WHERE "userId" = $1',
      },
      {
        target: rollbackCommit,
        stage: 'коммита',
        reference: 'REFERENCES "user" ("id") DEFERRABLE INITIALLY DEFERRED',
        insert: 'INSERT INTO test_delete_reference VALUES ($1)',
      },
    ])(
      'сохраняет профиль и все списки при отказе БД на этапе $stage',
      async ({ target, reference, insert }) => {
        const before = await Promise.all(
          kinds.map(async (kind) => {
            const response = await entries(target.id, kind).expect(200);
            return { kind, body: response.body as unknown };
          }),
        );

        await api.db.query(
          `CREATE TABLE test_delete_reference (id uuid ${reference})`,
        );
        try {
          await api.db.query(insert, [target.id]);
          await remove(target.id).expect(
            500,
            error(500, 'Internal server error'),
          );
          await profile(target.id).expect(200, target);
          await summary(target.id).expect(200, fullSummary);
          for (const { kind, body } of before) {
            const after = await entries(target.id, kind).expect(200);
            expect(after.body).toStrictEqual(body);
          }
        } finally {
          await api.db.query('DROP TABLE test_delete_reference');
        }
        await remove(target.id).expect(204, '');
      },
    );

    it('прекращает доступ со старым токеном удалённого аккаунта', async () => {
      await profile(deleted.id, deleted).expect(200);
      await remove(deleted.id).expect(204, '');
      await list(deleted).expect(401, inactiveToken);
      await profile(deleted.id, deleted).expect(401, inactiveToken);
      await edit(deleted.id, { name: 'После удаления' }, deleted).expect(
        401,
        inactiveToken,
      );
    });

    it('возвращает 404 для профиля и сводки удалённого аккаунта по обоим идентификаторам', async () => {
      await remove(removed.id).expect(204, '');
      for (const by of identifiers) {
        const identifier = identify(removed, by);
        await profile(identifier).expect(404, notFound);
        await summary(identifier).expect(404, notFound);
      }
      await list(actors.admin, { search: removed.username }).expect(200, []);
    });

    it('при одновременном удалении по UUID и логину удаляет аккаунт ровно один раз', async () => {
      const responses = await Promise.all([
        remove(simultaneous.id),
        remove(simultaneous.username),
      ]);
      const [success, failure] = responses.sort((a, b) => a.status - b.status);
      expect(success.status).toBe(204);
      expect(success.text).toBe('');
      expect(failure.status).toBe(404);
      expect(failure.body).toStrictEqual(notFound);
      await profile(simultaneous.id).expect(404, notFound);
      await summary(simultaneous.username).expect(404, notFound);
    });
  });
});
