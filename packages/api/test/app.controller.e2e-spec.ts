import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { MISSING_ID, startApi, type TestApi } from './support/api';

describe('AppController (e2e)', () => {
  let api: TestApi;

  beforeAll(async () => {
    api = await startApi();
  });

  afterAll(async () => {
    await api?.close();
  });

  describe('GET /', () => {
    it('без токена возвращает приветствие', async () => {
      await request(api.server)
        .get('/')
        .expect(200)
        .expect('Content-Type', 'text/html; charset=utf-8')
        .expect('Hello World!');
    });
  });

  it('публикует Swagger UI без сессии', async () => {
    await request(api.server)
      .get('/api')
      .expect(200)
      .expect('Content-Type', /text\/html/);
  });

  it('пропускает CORS preflight до проверки Bearer', async () => {
    const origin = process.env.CORS_ORIGIN || 'http://localhost:33000';
    await request(api.server)
      .options('/users')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization')
      .expect('Access-Control-Allow-Origin', origin)
      .expect('Access-Control-Allow-Headers', /Authorization/i)
      .expect(204);
  });

  it.each(['games', 'series'])(
    'описывает в OpenAPI отказ в записи для %s без сессии и без прав ADMIN',
    async (resource) => {
      const response = await request(api.server).get('/api-json').expect(200);
      const { paths } = response.body as OpenAPIObject;
      const collection = paths[`/${resource}`];
      const resourceById = paths[`/${resource}/{id}`];
      const writes = [
        collection?.post,
        resourceById?.put,
        resourceById?.delete,
      ];
      for (const operation of writes) {
        expect(operation?.responses[401]).toHaveProperty(
          'headers.WWW-Authenticate.schema.example',
          'Bearer',
        );
        for (const status of [401, 403]) {
          expect(operation?.responses[status]).toMatchObject({
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ApiErrorDto' },
              },
            },
          });
        }
      }
    },
  );

  it('требует Bearer у всех операций OpenAPI кроме четырёх публичных', async () => {
    const response = await request(api.server).get('/api-json').expect(200);
    const document = response.body as OpenAPIObject;
    const publicRoutes = [
      'GET /',
      'POST /auth/guest',
      'POST /auth/login',
      'POST /auth/register',
    ];
    const open: string[] = [];
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const operation = item?.[method];
        if (!operation) continue;
        const route = `${method.toUpperCase()} ${path}`;
        if (publicRoutes.includes(route)) {
          expect(operation.security).toBeUndefined();
          expect(operation.responses[401] ?? {}).not.toHaveProperty(
            'headers.WWW-Authenticate',
          );
          open.push(route);
          continue;
        }
        expect(operation.security).toStrictEqual([{ bearer: [] }]);
        expect(operation.responses[401]).toMatchObject({
          headers: {
            'WWW-Authenticate': {
              schema: { type: 'string', example: 'Bearer' },
            },
          },
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ApiErrorDto' },
            },
          },
        });
        const url = path.replace(/\{[^}]+\}/g, MISSING_ID);
        await request(api.server)
          [method](url)
          .expect('WWW-Authenticate', 'Bearer')
          .expect(401, {
            status: 401,
            message: 'Authorization token required',
            violations: {},
          });
      }
    }
    expect(open.sort()).toStrictEqual(publicRoutes);
  });
});
