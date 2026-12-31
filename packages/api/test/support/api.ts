import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureHttp, httpOptions } from '../../src/app.setup';
import { User } from '../../src/users/entities/user.entity';
import { UserRole } from '../../src/users/users.constants';
import { createTestDatabase } from './database';

export const MISSING_ID = '00000000-0000-4000-8000-000000000404';
export const TEST_PASSWORD = 'password123';
export const PNG_IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

export interface TestApi {
  server: App;
  db: DataSource;
  close(): Promise<void>;
}

export async function startApi(): Promise<TestApi> {
  const db = await createTestDatabase();
  try {
    // ServeStaticModule selects its loader during compile(), before Nest's
    // testing module would normally create an adapter.
    const adapter = new ExpressAdapter();
    const host = new HttpAdapterHost();
    host.httpAdapter = adapter;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HttpAdapterHost)
      .useValue(host)
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    const app = module.createNestApplication<INestApplication<App>>(
      adapter,
      httpOptions,
    );
    configureHttp(app);
    // Keep one listener per file, including for overlapping HTTP requests.
    await app.listen(0, '127.0.0.1');
    return {
      server: app.getHttpServer(),
      db,
      close: () => app.close(),
    };
  } catch (error) {
    if (db.isInitialized) await db.destroy();
    throw error;
  }
}

type Profile = Pick<User, 'id' | 'username' | 'email' | 'name' | 'role'>;
export type Actor = Profile & { token: string };
export interface Actors {
  admin: Actor;
  user: Actor;
  guest: Actor;
}

interface ActorInput {
  username: string;
  role?: UserRole;
  name?: string;
  email?: string | null;
  password?: string;
  id?: string;
}

async function signIn(login: request.Test): Promise<Actor> {
  const response = await login.expect(200);
  const { user, token } = response.body as { user: Profile; token: string };
  if (!user?.id || typeof token !== 'string' || !token) {
    throw new Error('Test login did not return a user and a token');
  }
  const { id, username, email, name, role } = user;
  return { id, username, email, name, role, token };
}

export async function createActor(
  api: TestApi,
  input: ActorInput,
): Promise<Actor> {
  const { username, password = TEST_PASSWORD } = input;
  await api.db.getRepository(User).insert({
    id: input.id,
    username,
    email: input.email === undefined ? `${username}@test.dev` : input.email,
    name: input.name ?? username,
    role: input.role ?? UserRole.USER,
    isActive: true,
    passwordHash: await hash(password, 4),
  });
  return signIn(
    request(api.server)
      .post('/auth/login')
      .send({ identifier: username, password }),
  );
}

export async function createActors(api: TestApi): Promise<Actors> {
  const admin = await createActor(api, {
    username: 'admin',
    role: UserRole.ADMIN,
  });
  const user = await createActor(api, { username: 'user' });
  const guest = await signIn(request(api.server).post('/auth/guest'));
  return { admin, user, guest };
}

// Only negative cases need tokens that the public login cannot issue.
function rejectedToken(
  userId: string,
  role: UserRole,
  expiresIn: number,
): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is required for API tests');
  return jwt.sign({ userId, role }, secret, { expiresIn });
}

export function expiredToken(actor: Actor): string {
  return rejectedToken(actor.id, actor.role, -60);
}

export function tokenWithInvalidUserId(): string {
  return rejectedToken('not-a-uuid', UserRole.USER, 3600);
}
