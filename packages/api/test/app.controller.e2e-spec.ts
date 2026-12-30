import request from 'supertest';
import { startApi, type TestApi } from './support/api';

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
});
