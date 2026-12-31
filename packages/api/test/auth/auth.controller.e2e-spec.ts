import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { User } from '../../src/users/entities/user.entity';
import { GUEST_USER_ID, UserRole } from '../../src/users/users.constants';
import {
  createActor,
  createActors,
  expiredToken,
  startApi,
  TEST_PASSWORD,
  type Actor,
  type Actors,
  type TestApi,
} from '../support/api';

type Account = Pick<Actor, 'id' | 'name' | 'username' | 'email' | 'role'>;
type Identity = Pick<Account, 'name' | 'username' | 'email'>;

interface Session {
  token: string;
  user: Account & {
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const timestamp: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);
const sessionToken: unknown = expect.stringMatching(/^\S+$/);
const IDENTIFIER_REQUIRED = 'Username or email is required';
const USERNAME_FORMAT =
  'Username must contain 1 to 50 Latin letters, digits or underscores';
const PASSWORD_LENGTH = 'password must be longer than or equal to 6 characters';
const USERNAME_TAKEN = 'Username already exists';
const EMAIL_TAKEN = 'Email already exists';
const INVALID_PASSWORDS = [null, 12345678, false, [], '', '12345'];

const serverError = {
  status: 500,
  message: 'Internal server error',
  violations: {},
};

async function withInvalidTokenLifetime(check: () => Promise<void>) {
  const lifetime = process.env.JWT_EXPIRES_IN;
  process.env.JWT_EXPIRES_IN = 'invalid-duration';
  try {
    await check();
  } finally {
    if (lifetime === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = lifetime;
  }
}

const registration = { name: 'Анна', password: TEST_PASSWORD };
const ownerProfile = {
  name: 'Display Name',
  username: 'Case_Login',
  email: 'Case.Login@Test.dev',
};
const credentials = {
  identifier: ownerProfile.username,
  password: TEST_PASSWORD,
};
const guest: Account = {
  id: GUEST_USER_ID,
  username: 'guest',
  email: null,
  name: 'Гость',
  role: UserRole.GUEST,
};

function profile({ id, name, username, email, role }: Account) {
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

function unauthorized(message: string) {
  return { status: 401, message, violations: {} };
}

function expectViolations(
  response: request.Response,
  violations: Record<string, string>,
) {
  expect(response.status).toBe(422);
  expect(response.body).toStrictEqual({
    status: 422,
    message: Object.values(violations)[0],
    violations,
  });
}

describe('AuthController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let owner: Account;
  let emailOnly: Account;
  let inactive: Actor;
  let reactivated: Actor;
  let migratedGuest: User;

  const register = (body: object) =>
    request(api.server)
      .post('/auth/register')
      .send(body)
      .expect('Content-Type', /application\/json/);
  const login = (body: object) =>
    request(api.server)
      .post('/auth/login')
      .send(body)
      .expect('Content-Type', /application\/json/);
  const loginAsGuest = () =>
    request(api.server)
      .post('/auth/guest')
      .expect('Content-Type', /application\/json/);
  const me = (bearer: string) =>
    request(api.server)
      .get('/auth/me')
      .auth(bearer, { type: 'bearer' })
      .expect('Content-Type', /application\/json/);

  async function expectSession(response: request.Response, account: Account) {
    const session = response.body as Session;
    expect(session).toStrictEqual({
      token: sessionToken,
      user: profile(account),
    });
    await me(session.token).expect(200, session.user);
  }

  async function expectRegistration(
    response: request.Response,
    identity: Identity,
  ) {
    expect(response.status).toBe(201);
    const { user } = response.body as Session;
    expect(user.id).toMatch(UUID);
    await expectSession(response, {
      ...identity,
      id: user.id,
      role: UserRole.USER,
    });
  }

  async function withInactiveGuest(check: () => Promise<void>) {
    const users = api.db.getRepository(User);
    await users.update(GUEST_USER_ID, { isActive: false });
    try {
      await check();
    } finally {
      await users.update(GUEST_USER_ID, {
        isActive: true,
        updatedAt: migratedGuest.updatedAt,
      });
    }
  }

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const users = api.db.getRepository(User);
    migratedGuest = await users
      .createQueryBuilder('guest')
      .addSelect('guest.passwordHash')
      .where('guest.id = :id', { id: GUEST_USER_ID })
      .getOneOrFail();

    const { id } = await createActor(api, ownerProfile);
    owner = { ...ownerProfile, id, role: UserRole.USER };
    await createActor(api, {
      name: ownerProfile.username,
      username: 'namesake',
      password: 'other-password',
    });

    const email = 'email-login@test.dev';
    const registrationResponse = await register({
      ...registration,
      email,
    }).expect(201);
    const { user } = registrationResponse.body as Session;
    emailOnly = {
      id: user.id,
      name: registration.name,
      username: null,
      email,
      role: UserRole.USER,
    };

    // Старые username могли быть адресами электронной почты.
    await createActor(api, { username: 'Legacy.Login@Old.dev', email: null });
    await createActor(api, { username: 'Shared.Login@Test.dev', email: null });
    const emailOwner = await createActor(api, { username: 'email_owner' });
    await users.update(emailOwner.id, {
      username: null,
      email: 'shared.login@test.dev',
    });

    // Все токены получены до изменения состояния соответствующего аккаунта.
    inactive = await createActor(api, { username: 'inactive' });
    reactivated = await createActor(api, { username: 'reactivated' });
    await users.update([inactive.id, reactivated.id], { isActive: false });
    await users.update(reactivated.id, { isActive: true });
  });

  afterAll(async () => {
    await api?.close();
  });

  it.each(['/auth/login', '/auth/register'])(
    'POST %s отклоняет неподдерживаемый тип тела до проверки полей',
    async (path) => {
      await request(api.server)
        .post(path)
        .type('text')
        .send('invalid')
        .expect(415, {
          status: 415,
          message: 'Ожидается application/json',
          violations: {},
        });
    },
  );

  describe('POST /auth/register', () => {
    it('не требует действующей сессии для регистрации', async () => {
      const username = 'register_with_old_token';
      const response = await register({ ...registration, username }).auth(
        'invalid',
        { type: 'bearer' },
      );
      await expectRegistration(response, {
        username,
        name: registration.name,
        email: null,
      });
    });

    it('откатывает создание аккаунта при ошибке выпуска JWT', async () => {
      const identity = {
        name: registration.name,
        username: 'signup_signing',
        email: 'signup_signing@test.dev',
      };
      const body = { ...identity, password: TEST_PASSWORD };
      await withInvalidTokenLifetime(async () => {
        await register(body).expect(500, serverError);
      });

      await login({
        identifier: identity.username,
        password: TEST_PASSWORD,
      }).expect(401, unauthorized('Invalid credentials'));
      await expectRegistration(await register(body), identity);
    });

    it('при отказе PostgreSQL на коммите не выдаёт сессию и освобождает логин и email', async () => {
      const identity = {
        name: registration.name,
        username: 'signup_commit',
        email: 'signup_commit@test.dev',
      };
      const body = { ...identity, password: TEST_PASSWORD };
      await api.db.query(
        'CREATE TABLE test_registration (id uuid PRIMARY KEY)',
      );
      try {
        await api.db
          .query(`ALTER TABLE "user" ADD CONSTRAINT test_registration_id
          FOREIGN KEY ("id") REFERENCES test_registration (id)
          DEFERRABLE INITIALLY DEFERRED NOT VALID`);
        await register(body).expect(500, serverError);
      } finally {
        await api.db.query(
          'ALTER TABLE "user" DROP CONSTRAINT IF EXISTS test_registration_id',
        );
        await api.db.query('DROP TABLE test_registration');
      }

      await login({
        identifier: identity.email,
        password: TEST_PASSWORD,
      }).expect(401, unauthorized('Invalid credentials'));
      await expectRegistration(await register(body), identity);
    });

    it('выдаёт сессию USER и убирает пробелы по краям полей, сохраняя регистр', async () => {
      const response = await register({
        name: '  Анна Мария  ',
        username: '  Mixed_Case9  ',
        email: '  Trimmed.Email@Test.dev  ',
        password: TEST_PASSWORD,
      });

      await expectRegistration(response, {
        name: 'Анна Мария',
        username: 'Mixed_Case9',
        email: 'Trimmed.Email@Test.dev',
      });
    });

    it.each([
      { username: 'only_username', fields: {} },
      { username: 'null_email', fields: { email: null } },
      { username: 'blank_email', fields: { email: '   ' } },
    ])(
      'создаёт профиль без email для $username',
      async ({ username, fields }) => {
        const response = await register({
          ...registration,
          username,
          ...fields,
        });

        await expectRegistration(response, {
          name: registration.name,
          username,
          email: null,
        });
      },
    );

    it.each([
      { email: 'only-email@test.dev', fields: {} },
      { email: 'null-username@test.dev', fields: { username: null } },
      { email: 'blank-username@test.dev', fields: { username: '   ' } },
    ])('создаёт профиль без username для $email', async ({ email, fields }) => {
      const response = await register({ ...registration, email, ...fields });

      await expectRegistration(response, {
        name: registration.name,
        username: null,
        email,
      });
    });

    it.each([
      { length: 1, name: 'Я', username: 'short_name' },
      { length: 255, name: '😀'.repeat(255), username: 'long_name' },
    ])(
      'принимает имя длиной $length после удаления пробелов по краям',
      async ({ name, username }) => {
        const response = await register({
          ...registration,
          name: `  ${name}  `,
          username,
        });

        await expectRegistration(response, { name, username, email: null });
      },
    );

    it.each([
      { length: 1, username: 'q' },
      { length: 50, username: `Long_${'x'.repeat(44)}9` },
    ])(
      'принимает username длиной $length после удаления пробелов по краям',
      async ({ username }) => {
        const response = await register({
          ...registration,
          username: ` ${username} `,
        });

        await expectRegistration(response, {
          name: registration.name,
          username,
          email: null,
        });
      },
    );

    it.each([
      {
        label: 'из шести символов',
        username: 'short_password',
        password: '123456',
      },
      {
        label: 'с пробелами по краям',
        username: 'spaced_password',
        password: '  pass word  ',
      },
    ])('позволяет войти с паролем $label', async ({ username, password }) => {
      const response = await register({
        ...registration,
        username,
        password,
      }).expect(201);
      const { user } = response.body as Session;

      const signedIn = await login({ identifier: username, password }).expect(
        200,
      );
      await expectSession(signedIn, user);
    });

    it('не позволяет войти с обрезанным паролем', async () => {
      const username = 'trimmed_password';
      await register({
        ...registration,
        username,
        password: '  pass word  ',
      }).expect(201);

      await login({ identifier: username, password: 'pass word' }).expect(
        401,
        unauthorized('Invalid credentials'),
      );
    });

    it.each([
      { label: 'пропущены', fields: {} },
      { label: 'равны null', fields: { username: null, email: null } },
      { label: 'пусты', fields: { username: '   ', email: '' } },
    ])(
      'указывает обе ошибки, когда username и email $label',
      async ({ fields }) => {
        expectViolations(await register({ ...registration, ...fields }), {
          username: IDENTIFIER_REQUIRED,
          email: IDENTIFIER_REQUIRED,
        });
      },
    );

    it('требует имя и пароль в пустом теле', async () => {
      expectViolations(await register({}), {
        name: 'name must be a string',
        password: PASSWORD_LENGTH,
      });
    });

    it.each([
      { field: 'name', value: null },
      { field: 'name', value: 42 },
      { field: 'username', value: 0 },
      { field: 'username', value: [] },
      { field: 'email', value: 42 },
      { field: 'email', value: true },
    ])(
      'отклоняет нестроковое поле $field со значением $value',
      async ({ field, value }) => {
        const response = await register({
          ...registration,
          username: 'invalid_type',
          [field]: value,
        });

        expectViolations(response, { [field]: `${field} must be a string` });
      },
    );

    it.each([
      { label: 'из пробелов', name: '   ', message: 'Name is required' },
      {
        label: 'из 256 символов',
        name: 'я'.repeat(256),
        message: 'Name must be at most 255 characters',
      },
    ])('отклоняет имя $label', async ({ name, message }) => {
      expectViolations(
        await register({ ...registration, name, username: 'invalid_name' }),
        { name: message },
      );
    });

    it.each([
      'u'.repeat(51),
      'with-hyphen',
      'with space',
      'dot.name',
      'кириллица',
      'at@sign.dev',
    ])(
      'отклоняет недопустимый username «%s» даже при корректном email',
      async (username) => {
        const response = await register({
          ...registration,
          username,
          email: 'valid@test.dev',
        });

        expectViolations(response, { username: USERNAME_FORMAT });
      },
    );

    it.each([
      'not-an-email',
      'missing@tld',
      'two@@test.dev',
      'inner space@test.dev',
    ])(
      'отклоняет некорректный email «%s» даже при допустимом username',
      async (email) => {
        const response = await register({
          ...registration,
          username: 'valid_username',
          email,
        });

        expectViolations(response, {
          email: 'Email must be a valid email address',
        });
      },
    );

    it.each(INVALID_PASSWORDS)(
      'возвращает первую ошибку длины для пароля %p',
      async (password) => {
        expectViolations(
          await register({
            ...registration,
            username: 'invalid_password',
            password,
          }),
          {
            password: PASSWORD_LENGTH,
          },
        );
      },
    );

    it('сообщает об ошибке пароля из пробелов вместе с ошибками профиля', async () => {
      expectViolations(await register({ name: ' ', password: '      ' }), {
        name: 'Name is required',
        username: IDENTIFIER_REQUIRED,
        email: IDENTIFIER_REQUIRED,
        password: 'Password is required',
      });
    });

    it.each([
      { field: 'id', value: GUEST_USER_ID },
      { field: 'role', value: UserRole.ADMIN },
      { field: 'isActive', value: false },
      { field: 'passwordHash', value: 'hash' },
      { field: 'extra', value: 'unknown' },
    ])('отклоняет лишнее поле $field', async ({ field, value }) => {
      const response = await register({
        ...registration,
        username: 'unexpected_field',
        [field]: value,
      });

      expectViolations(response, {
        [field]: `property ${field} should not exist`,
      });
    });

    it.each(['Case_Login', '  case_LOGIN  ', 'guest', 'GUEST', 'INACTIVE'])(
      'не позволяет занять username «%s»',
      async (username) => {
        expectViolations(await register({ ...registration, username }), {
          username: USERNAME_TAKEN,
        });
      },
    );

    it.each([
      '  CASE.login@test.DEV  ',
      'legacy.login@old.DEV',
      'inactive@test.dev',
    ])(
      'не позволяет занять email «%s» другого аккаунта или его старый username',
      async (email) => {
        expectViolations(await register({ ...registration, email }), {
          email: EMAIL_TAKEN,
        });
      },
    );

    it('возвращает обе ошибки, если заняты и username, и email', async () => {
      const response = await register({
        ...registration,
        username: 'case_LOGIN',
        email: 'CASE.login@test.dev',
      });

      expectViolations(response, {
        username: USERNAME_TAKEN,
        email: EMAIL_TAKEN,
      });
    });

    it('оставляет email свободным после отказа из-за занятого username', async () => {
      const email = 'retry@test.dev';
      expectViolations(
        await register({ ...registration, username: 'guest', email }),
        { username: USERNAME_TAKEN },
      );

      await expectRegistration(await register({ ...registration, email }), {
        name: registration.name,
        username: null,
        email,
      });
    });

    it.each([
      {
        field: 'username',
        username: 'concurrent',
        email: null,
        message: USERNAME_TAKEN,
      },
      {
        field: 'email',
        username: null,
        email: 'concurrent@test.dev',
        message: EMAIL_TAKEN,
      },
    ])(
      'при одновременной регистрации с одним $field выдаёт только одну сессию',
      async ({ field, username, email, message }) => {
        const body = { ...registration, username, email };
        const responses = await Promise.all([register(body), register(body)]);
        const created = responses.find(({ status }) => status === 201);
        const conflict = responses.find(({ status }) => status === 422);
        if (!created || !conflict)
          throw new Error('Ожидались ответы 201 и 422');

        expectViolations(conflict, { [field]: message });
        await expectRegistration(created, { name: body.name, username, email });
      },
    );

    it('создаёт отдельный аккаунт при отключённом гостевом входе', async () => {
      await withInactiveGuest(async () => {
        const username = 'guest_disabled';
        const response = await register({ ...registration, username });

        await expectRegistration(response, {
          name: registration.name,
          username,
          email: null,
        });
      });
    });
  });

  describe('POST /auth/login', () => {
    it('разрешает новый вход с просроченной сессией в заголовке', async () => {
      const response = await login(credentials)
        .auth(expiredToken(actors.user), { type: 'bearer' })
        .expect(200);
      await expectSession(response, owner);
    });

    it('отличает ошибку пароля от требования Bearer', async () => {
      const response = await login({
        ...credentials,
        password: 'wrong-password',
      }).expect(401, unauthorized('Invalid credentials'));
      expect(response.headers).not.toHaveProperty('www-authenticate');
    });

    it('при ошибке выпуска JWT возвращает 500 без профиля и деталей сбоя', async () => {
      await withInvalidTokenLifetime(async () => {
        await login(credentials).expect(500, serverError);
      });
    });

    it.each([
      { field: 'username', identifier: '  CASE_login  ' },
      { field: 'email', identifier: '  case.LOGIN@test.dev  ' },
    ])(
      'выдаёт сессию владельца по $field без учёта регистра и крайних пробелов',
      async ({ identifier }) => {
        const response = await login({ ...credentials, identifier }).expect(
          200,
        );

        await expectSession(response, owner);
      },
    );

    it('выдаёт сессию по email для аккаунта без username', async () => {
      const response = await login({
        ...credentials,
        identifier: 'EMAIL-LOGIN@test.dev',
      }).expect(200);

      await expectSession(response, emailOnly);
    });

    it('возвращает профиль администратора с его ролью', async () => {
      const response = await login({
        ...credentials,
        identifier: actors.admin.username,
      }).expect(200);

      await expectSession(response, { ...actors.admin, role: UserRole.ADMIN });
    });

    it('не принимает пароль пользователя, чьё имя совпало с чужим username', async () => {
      await login({ ...credentials, password: 'other-password' }).expect(
        401,
        unauthorized('Invalid credentials'),
      );
    });

    it.each([
      { label: 'пустой строке', identifier: '' },
      { label: 'пробелам', identifier: ' \t ' },
      { label: 'отображаемому имени', identifier: 'Display Name' },
      { label: 'неизвестному username', identifier: 'unknown_username' },
      { label: 'неизвестному email', identifier: 'unknown@test.dev' },
      {
        label: 'совпадающим username и email разных пользователей',
        identifier: ' Shared.Login@Test.dev ',
      },
    ])('не выдаёт сессию по $label', async ({ identifier }) => {
      await login({ ...credentials, identifier }).expect(
        401,
        unauthorized('Invalid credentials'),
      );
    });

    it.each(['Case_Login', 'Case.Login@Test.dev', 'inactive'])(
      'не раскрывает состояние аккаунта «%s» при неверном пароле',
      async (identifier) => {
        await login({ identifier, password: 'wrong-password' }).expect(
          401,
          unauthorized('Invalid credentials'),
        );
      },
    );

    it.each([TEST_PASSWORD, '!!!!!!'])(
      'не позволяет войти в гостевой аккаунт с паролем «%s»',
      async (password) => {
        await login({ identifier: 'guest', password }).expect(
          401,
          unauthorized('Invalid credentials'),
        );
      },
    );

    it('сообщает о деактивации только при верном пароле', async () => {
      await login({ ...credentials, identifier: inactive.username }).expect(
        401,
        unauthorized('User is inactive'),
      );
    });

    it('снова выдаёт сессию после восстановления активности аккаунта', async () => {
      const body = { ...credentials, identifier: reactivated.username };
      await expectSession(await login(body).expect(200), reactivated);
    });

    it('требует идентификатор и пароль в пустом теле', async () => {
      expectViolations(await login({}), {
        identifier: 'identifier must be a string',
        password: PASSWORD_LENGTH,
      });
    });

    it.each([null, 0, false, [], {}])(
      'отклоняет нестроковый identifier %p',
      async (identifier) => {
        expectViolations(await login({ ...credentials, identifier }), {
          identifier: 'identifier must be a string',
        });
      },
    );

    it.each(INVALID_PASSWORDS)(
      'возвращает первую ошибку длины для пароля %p',
      async (password) => {
        expectViolations(await login({ ...credentials, password }), {
          password: PASSWORD_LENGTH,
        });
      },
    );

    it.each(['username', 'email', 'role'])(
      'отклоняет лишнее поле %s',
      async (field) => {
        expectViolations(await login({ ...credentials, [field]: 'extra' }), {
          [field]: `property ${field} should not exist`,
        });
      },
    );
  });

  describe('POST /auth/guest', () => {
    it('при ошибке выпуска JWT возвращает 500 без данных гостя', async () => {
      await withInvalidTokenLifetime(async () => {
        await loginAsGuest().expect(500, serverError);
      });
    });

    it('без пароля выдаёт сессию общего гостевого аккаунта', async () => {
      const response = await loginAsGuest().expect(200);

      await expectSession(response, guest);
    });

    it('позволяет гостевой вход при недействительном токене в заголовке', async () => {
      const response = await loginAsGuest()
        .auth('invalid', { type: 'bearer' })
        .expect(200);
      await expectSession(response, guest);
    });

    it('отклоняет попытку выбрать чужой аккаунт в теле запроса', async () => {
      await loginAsGuest()
        .send({
          id: actors.admin.id,
          username: actors.admin.username,
          role: UserRole.ADMIN,
        })
        .expect(422, {
          status: 422,
          message: 'Тело запроса не допускается',
          violations: {},
        });
    });

    it('не выдаёт новую сессию деактивированного гостя', async () => {
      await withInactiveGuest(async () => {
        await loginAsGuest().expect(401, unauthorized('User is inactive'));
      });
    });

    it('отказывает во входе при отсутствии общего гостевого аккаунта', async () => {
      const users = api.db.getRepository(User);
      await users.delete(GUEST_USER_ID);
      try {
        await loginAsGuest().expect(
          401,
          unauthorized('Guest account not found'),
        );
      } finally {
        await users.insert(migratedGuest);
      }
    });
  });

  describe('OpenAPI входа и регистрации', () => {
    let document: OpenAPIObject;

    beforeAll(async () => {
      const response = await request(api.server).get('/api-json').expect(200);
      document = response.body as OpenAPIObject;
    });

    it.each([
      {
        path: '/auth/register',
        body: 'RegisterDto',
        success: 201,
        errors: [400, 415, 422, 500],
      },
      {
        path: '/auth/login',
        body: 'LoginDto',
        success: 200,
        errors: [400, 401, 415, 422, 500],
      },
      {
        path: '/auth/guest',
        body: null,
        success: 200,
        errors: [400, 401, 422, 500],
      },
    ])(
      'описывает публичный POST $path и ошибки ApiErrorDto',
      ({ path, body, success, errors }) => {
        const operation = document.paths[path]?.post;
        expect(operation).not.toHaveProperty('security');
        if (body) {
          expect(operation?.requestBody).toMatchObject({
            required: true,
            content: {
              'application/json': {
                schema: { $ref: `#/components/schemas/${body}` },
              },
            },
          });
        } else {
          expect(operation).not.toHaveProperty('requestBody');
        }
        expect(operation?.responses[success]).toMatchObject({
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AuthResponseDto' },
            },
          },
        });
        for (const status of errors) {
          expect(operation?.responses[status]).toMatchObject({
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ApiErrorDto' },
              },
            },
          });
        }
      },
    );

    it.each(['LoginDto', 'RegisterDto'])(
      'запрещает лишние поля в схеме %s',
      (dto) => {
        expect(document.components?.schemas?.[dto]).toHaveProperty(
          'additionalProperties',
          false,
        );
      },
    );

    it('требует непустой логин или email и разрешает передать оба', () => {
      expect(document.components?.schemas?.RegisterDto).toHaveProperty(
        'anyOf',
        [
          {
            required: ['username'],
            properties: { username: { type: 'string', pattern: '\\S' } },
          },
          {
            required: ['email'],
            properties: { email: { type: 'string', pattern: '\\S' } },
          },
        ],
      );
    });

    it('различает обязательные поля, отсутствие и null в данных для регистрации', () => {
      expect(document.components?.schemas?.RegisterDto).toMatchObject({
        required: ['name', 'password'],
        properties: {
          name: { type: 'string', pattern: '\\S' },
          password: { type: 'string', minLength: 6, pattern: '\\S' },
          username: {
            type: 'string',
            nullable: true,
            pattern: '^\\s*[A-Za-z0-9_]{0,50}\\s*$',
          },
          email: { type: 'string', nullable: true },
        },
      });
    });

    it('требует идентификатор и пароль для входа', () => {
      expect(document.components?.schemas?.LoginDto).toMatchObject({
        required: ['identifier', 'password'],
        properties: {
          identifier: { type: 'string' },
          password: { type: 'string', minLength: 6 },
        },
      });
    });

    it('для каждой сессии возвращает токен и профиль из GET /auth/me', () => {
      expect(document.components?.schemas?.AuthResponseDto).toMatchObject({
        required: ['token', 'user'],
        properties: {
          token: { type: 'string' },
          user: { allOf: [{ $ref: '#/components/schemas/AuthUserDto' }] },
        },
      });
    });
  });
});
