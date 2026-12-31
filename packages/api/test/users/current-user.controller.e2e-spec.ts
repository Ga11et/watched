import type { OpenAPIObject } from '@nestjs/swagger';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { User } from '../../src/users/entities/user.entity';
import { GUEST_USER_ID, UserRole } from '../../src/users/users.constants';
import {
  createActor,
  createActors,
  expiredToken,
  startApi,
  TEST_PASSWORD,
  tokenWithInvalidUserId,
  type Actor,
  type Actors,
  type TestApi,
} from '../support/api';

const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);

function profile({ id, name, username, email, role }: Actor) {
  return {
    id,
    name,
    username,
    email,
    role,
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe('CurrentUserController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let promoted: Actor;
  let demoted: Actor;
  let inactive: Actor;
  let deleted: Actor;
  let renamed: Actor;

  const me = () =>
    request(api.server)
      .get('/auth/me')
      .expect('Content-Type', /application\/json/);

  const getProfile = (actor: Actor) =>
    me().auth(actor.token, { type: 'bearer' });

  function expectUnauthorized(test: request.Test, message: string) {
    return test
      .expect('WWW-Authenticate', 'Bearer')
      .expect(401, { status: 401, message, violations: {} });
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const users = api.db.getRepository(User);
    promoted = await createActor(api, { username: 'promoted' });
    demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });
    inactive = await createActor(api, { username: 'inactive' });
    deleted = await createActor(api, { username: 'deleted' });
    renamed = await createActor(api, { username: 'previous_name' });

    await users.update(promoted.id, { role: UserRole.ADMIN });
    await users.update(demoted.id, { role: UserRole.USER });
    await users.update(inactive.id, { isActive: false });
    await users.delete(deleted.id);
    await users.update(renamed.id, { name: 'Новое имя', username: null });
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /auth/me', () => {
    it.each(['guest', 'user', 'admin'] as const)(
      'возвращает только поля собственного профиля для %s',
      async (role) => {
        const actor = actors[role];
        const response = await getProfile(actor).expect(200);
        expect(response.body).toStrictEqual(profile(actor));
      },
    );

    it('показывает роль ADMIN по токену, выданному до повышения', async () => {
      const response = await getProfile(promoted).expect(200);
      expect(response.body).toStrictEqual(
        profile({ ...promoted, role: UserRole.ADMIN }),
      );
    });

    it('показывает роль USER по токену, выданному до понижения', async () => {
      const response = await getProfile(demoted).expect(200);
      expect(response.body).toStrictEqual(
        profile({ ...demoted, role: UserRole.USER }),
      );
    });

    it('показывает актуальные данные после смены имени и удаления логина', async () => {
      const response = await getProfile(renamed).expect(200);
      expect(response.body).toStrictEqual(
        profile({ ...renamed, name: 'Новое имя', username: null }),
      );
    });

    it('требует токен при отсутствии заголовка Authorization', async () => {
      await expectUnauthorized(me(), 'Authorization token required');
    });

    it('не принимает токен из cookie вместо заголовка Authorization', async () => {
      await expectUnauthorized(
        me().set('Cookie', `watched.auth.token=${actors.user.token}`),
        'Authorization token required',
      );
    });

    it('не принимает Basic вместо Bearer', async () => {
      await expectUnauthorized(
        me().auth('user', TEST_PASSWORD),
        'Authorization token required',
      );
    });

    it('отклоняет пустой Bearer', async () => {
      await expectUnauthorized(
        me().set('Authorization', 'Bearer '),
        'Authorization token required',
      );
    });

    it('отклоняет некорректный JWT', async () => {
      await expectUnauthorized(
        me().auth('invalid-token', { type: 'bearer' }),
        'Invalid token',
      );
    });

    it('возвращает 401 при повреждённом JSON внутри JWT', async () => {
      const parts = actors.user.token.split('.');
      parts[1] = Buffer.from('{').toString('base64url');
      await expectUnauthorized(
        me().auth(parts.join('.'), { type: 'bearer' }),
        'Invalid token',
      );
    });

    it('отклоняет токен с изменённой подписью', async () => {
      await expectUnauthorized(
        me().auth(`${actors.user.token}x`, { type: 'bearer' }),
        'Invalid token',
      );
    });

    it('отклоняет просроченный токен', async () => {
      await expectUnauthorized(
        me().auth(expiredToken(actors.user), { type: 'bearer' }),
        'Token expired',
      );
    });

    it('отклоняет подписанный токен без срока действия', async () => {
      const secret = process.env.JWT_SECRET;
      if (!secret) throw new Error('В тестах нужен JWT_SECRET');
      const token = jwt.sign({ userId: actors.user.id }, secret);
      await expectUnauthorized(
        me().auth(token, { type: 'bearer' }),
        'Invalid token',
      );
    });

    it('отклоняет подписанный токен с неверным UUID пользователя', async () => {
      await expectUnauthorized(
        me().auth(tokenWithInvalidUserId(), { type: 'bearer' }),
        'Invalid token',
      );
    });

    it('отклоняет токен удалённого пользователя', async () => {
      await expectUnauthorized(
        getProfile(deleted),
        'User not found or inactive',
      );
    });

    it('отклоняет токен, выданный пользователю до деактивации', async () => {
      await expectUnauthorized(
        getProfile(inactive),
        'User not found or inactive',
      );
    });

    it('отклоняет токен, выданный гостю до деактивации', async () => {
      const users = api.db.getRepository(User);
      const guest = await users.findOneByOrFail({ id: GUEST_USER_ID });
      await users.update(guest.id, { isActive: false });
      try {
        await expectUnauthorized(
          getProfile(actors.guest),
          'User not found or inactive',
        );
      } finally {
        await users.update(guest.id, {
          isActive: guest.isActive,
          updatedAt: guest.updatedAt,
        });
      }
    });

    it('при неизвестном алгоритме JWT возвращает 500 без запроса нового токена', async () => {
      const algorithm = process.env.JWT_ALGORITHM;
      process.env.JWT_ALGORITHM = 'unsupported';
      try {
        const response = await getProfile(actors.user).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
        expect(response.headers).not.toHaveProperty('www-authenticate');
      } finally {
        if (algorithm === undefined) delete process.env.JWT_ALGORITHM;
        else process.env.JWT_ALGORITHM = algorithm;
      }
    });

    it('при сбое проверки JWT возвращает 500 без деталей конфигурации и запроса нового токена', async () => {
      const secret = process.env.JWT_SECRET;
      if (!secret) throw new Error('В тестах нужен JWT_SECRET');
      delete process.env.JWT_SECRET;
      try {
        const response = await getProfile(actors.user).expect(500, {
          status: 500,
          message: 'Internal server error',
          violations: {},
        });
        expect(response.headers).not.toHaveProperty('www-authenticate');
      } finally {
        process.env.JWT_SECRET = secret;
      }
    });
  });

  describe('OpenAPI текущего пользователя', () => {
    let document: OpenAPIObject;

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it('сохраняет маршрут, идентификатор операции и требование Bearer', () => {
      const operation = document.paths['/auth/me']?.get;
      const error = { $ref: '#/components/schemas/ApiErrorDto' };
      expect(operation).toMatchObject({
        operationId: 'AuthController_getMe',
        tags: ['auth'],
        security: [{ bearer: [] }],
        responses: {
          200: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthUserDto' },
              },
            },
          },
          401: {
            headers: {
              'WWW-Authenticate': {
                schema: { type: 'string', example: 'Bearer' },
              },
            },
            content: { 'application/json': { schema: error } },
          },
          500: { content: { 'application/json': { schema: error } } },
        },
      });
      expect(operation).not.toHaveProperty('requestBody');
    });

    it('объявляет все поля профиля обязательными и допускает null для логина и почты', () => {
      const schema = document.components?.schemas?.AuthUserDto;
      if (!schema || !('properties' in schema))
        throw new Error('Нет схемы AuthUserDto');
      const fields = [
        'createdAt',
        'email',
        'id',
        'isActive',
        'name',
        'role',
        'updatedAt',
        'username',
      ];
      expect(Object.keys(schema.properties ?? {}).sort()).toStrictEqual(fields);
      expect(schema.required?.slice().sort()).toStrictEqual(fields);
      expect(schema.properties).toMatchObject({
        id: { type: 'string', format: 'uuid' },
        username: { type: 'string', nullable: true },
        email: { type: 'string', nullable: true },
        name: { type: 'string' },
        role: { type: 'string', enum: ['ADMIN', 'USER', 'GUEST'] },
        isActive: { type: 'boolean' },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
      });
    });
  });
});
