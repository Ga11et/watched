import request from 'supertest';
import { User, UserRole } from '../../src/users/entities/user.entity';
import { GUEST_USER_ID } from '../../src/users/users.constants';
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
  let deleted: Actor;
  let promoted: Actor;
  let demoted: Actor;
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
    deleted = await createActor(api, { username: 'deleted' });
    promoted = await createActor(api, { username: 'promoted' });
    demoted = await createActor(api, {
      username: 'demoted',
      role: UserRole.ADMIN,
    });
    await users.update([inactive.id, reactivated.id], { isActive: false });
    await users.update(reactivated.id, { isActive: true });
    await users.delete(deleted.id);
    await users.update(promoted.id, { role: UserRole.ADMIN });
    await users.update(demoted.id, { role: UserRole.USER });
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('POST /auth/register', () => {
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
        const [created, conflict] = responses.sort(
          (a, b) => a.status - b.status,
        );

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
    it('без пароля выдаёт сессию общего гостевого аккаунта', async () => {
      const response = await loginAsGuest().expect(200);

      await expectSession(response, guest);
    });

    it('игнорирует попытку выбрать чужой аккаунт в теле запроса', async () => {
      const response = await loginAsGuest()
        .send({
          id: actors.admin.id,
          username: actors.admin.username,
          role: UserRole.ADMIN,
        })
        .expect(200);

      await expectSession(response, guest);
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

  describe('GET /auth/me', () => {
    it.each(['guest', 'user', 'admin'] as const)(
      'возвращает только поля собственного профиля для %s',
      async (role) => {
        const actor = actors[role];
        const response = await me(actor.token).expect(200);

        expect(response.body).toStrictEqual(profile(actor));
      },
    );

    it('показывает роль ADMIN по токену, выданному до повышения', async () => {
      const response = await me(promoted.token).expect(200);

      expect(response.body).toStrictEqual(
        profile({ ...promoted, role: UserRole.ADMIN }),
      );
    });

    it('показывает роль USER по токену, выданному до понижения', async () => {
      const response = await me(demoted.token).expect(200);

      expect(response.body).toStrictEqual(
        profile({ ...demoted, role: UserRole.USER }),
      );
    });

    it('требует токен при отсутствии заголовка Authorization', async () => {
      await request(api.server)
        .get('/auth/me')
        .expect(401, unauthorized('Authorization token required'));
    });

    it('не принимает токен из cookie вместо заголовка Authorization', async () => {
      await request(api.server)
        .get('/auth/me')
        .set('Cookie', `watched.auth.token=${actors.user.token}`)
        .expect(401, unauthorized('Authorization token required'));
    });

    it('не принимает Basic вместо Bearer', async () => {
      await request(api.server)
        .get('/auth/me')
        .auth(credentials.identifier, credentials.password)
        .expect(401, unauthorized('Authorization token required'));
    });

    it('отклоняет пустой Bearer', async () => {
      await me('').expect(401, unauthorized('Authorization token required'));
    });

    it('отклоняет некорректный JWT', async () => {
      await me('invalid-token').expect(401, unauthorized('Invalid token'));
    });

    it('отклоняет токен с изменённой подписью', async () => {
      await me(`${actors.user.token}x`).expect(
        401,
        unauthorized('Invalid token'),
      );
    });

    it('отклоняет просроченный токен', async () => {
      await me(expiredToken(actors.user)).expect(
        401,
        unauthorized('Token expired'),
      );
    });

    it('отклоняет подписанный токен с неверным UUID пользователя', async () => {
      await me(tokenWithInvalidUserId()).expect(
        401,
        unauthorized('Invalid token'),
      );
    });

    it('отклоняет токен удалённого пользователя', async () => {
      await me(deleted.token).expect(
        401,
        unauthorized('User not found or inactive'),
      );
    });

    it('отклоняет токен, выданный пользователю до деактивации', async () => {
      await me(inactive.token).expect(
        401,
        unauthorized('User not found or inactive'),
      );
    });

    it('отклоняет токен, выданный гостю до деактивации', async () => {
      await withInactiveGuest(async () => {
        await me(actors.guest.token).expect(
          401,
          unauthorized('User not found or inactive'),
        );
      });
    });
  });
});
