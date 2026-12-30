import { randomUUID } from 'node:crypto';
import { access, rm } from 'node:fs/promises';
import request from 'supertest';
import { cleanupFiles } from '../../src/files/commands/cleanup-files.command';
import { TemporaryFile } from '../../src/files/entities/temporary-file.entity';
import { FilesRepository } from '../../src/files/files.repository';
import { FilesService } from '../../src/files/files.service';
import {
  type Actors,
  createActors,
  PNG_IMAGE,
  startApi,
  type TestApi,
} from '../support/api';

describe('FilesController (e2e)', () => {
  let api: TestApi;
  let actors: Actors;
  let files: FilesService;

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
    const repository = new FilesRepository(api.db.getRepository(TemporaryFile));
    files = new FilesService(repository, api.db);
  });

  afterAll(async () => {
    await rm(`uploads/${directory}`, { recursive: true, force: true });
    await api?.close();
  });

  function upload(role: keyof Actors = 'admin') {
    return request(api.server)
      .post('/files')
      .auth(actors[role].token, { type: 'bearer' });
  }

  async function uploadFile(
    bytes: Buffer = PNG_IMAGE,
    filename = 'portrait.png',
  ): Promise<string> {
    const response = await upload().attach('file', bytes, filename).expect(201);
    const { id } = response.body as { id: string };
    return id;
  }

  const directory = `test-${randomUUID()}`;

  function tryPublish(fileId: string) {
    return files.withUpload(
      { fileId, ownerId: actors.admin.id, directory },
      (_manager, path) => Promise.resolve(path),
    );
  }

  async function publish(id: string): Promise<string> {
    const path = await tryPublish(id);
    if (!path) throw new Error('Загрузка недоступна');
    return path;
  }

  async function privatePath(id: string) {
    const file = await api.db
      .getRepository(TemporaryFile)
      .findOneByOrFail({ id });
    return file.path;
  }

  describe('POST /files', () => {
    it('проверяет сессию до чтения файла', async () => {
      await request(api.server).post('/files').expect(401);
    });

    it('отказывает гостю до проверки содержимого запроса', async () => {
      await upload('guest').send({}).expect(403);
    });

    it.each(['user', 'admin'] as const)(
      'выдаёт %s только ID и срок на привязку',
      async (role) => {
        const start = Date.now();
        const response = await upload(role)
          .attach('file', PNG_IMAGE, 'photo.png')
          .expect(201);
        const { id, expiresAt } = response.body as {
          id: string;
          expiresAt: string;
        };
        expect(response.body).toEqual({ id, expiresAt });
        expect(id).toMatch(/^[a-f0-9-]{36}$/);
        const day = 24 * 60 * 60 * 1000;
        expect(Date.parse(expiresAt)).toBeGreaterThanOrEqual(start + day);
        expect(Date.parse(expiresAt)).toBeLessThanOrEqual(Date.now() + day);
      },
    );

    it('отклоняет JSON на маршруте загрузки', async () => {
      await upload().send({ file: 'photo.png' }).expect(415);
    });

    it('отклоняет второй файл', async () => {
      await upload()
        .attach('file', PNG_IMAGE, 'one.png')
        .attach('file', PNG_IMAGE, 'two.png')
        .expect(400);
    });

    it('отклоняет лишнее текстовое поле', async () => {
      await upload()
        .field('ownerId', actors.user.id)
        .attach('file', PNG_IMAGE, 'photo.png')
        .expect(400);
    });

    it('требует файл в поле file', async () => {
      await upload().attach('photo', PNG_IMAGE, 'photo.png').expect(400);
    });

    it('возвращает ошибку поля для пустой формы', async () => {
      await upload()
        .set('Content-Type', 'multipart/form-data; boundary=example')
        .send(Buffer.from('--example--\r\n'))
        .expect(422, {
          status: 422,
          message: 'Файл обязателен',
          violations: { file: 'Файл обязателен' },
        });
    });

    it.each([
      { filename: 'photo.jpg', bytes: PNG_IMAGE, type: 'image/jpeg' },
      {
        filename: 'partial.png',
        bytes: PNG_IMAGE.subarray(0, 48),
        type: 'image/png',
      },
      {
        filename: 'photo.webp',
        bytes: Buffer.from('original'),
        type: 'image/webp',
      },
      {
        filename: 'photo.gif',
        bytes: Buffer.from(
          'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
          'base64',
        ),
        type: 'image/gif',
      },
      {
        filename: 'page.html',
        bytes: Buffer.from('<p>file</p>'),
        type: 'application/octet-stream',
      },
      {
        filename: 'empty.bin',
        bytes: Buffer.alloc(0),
        type: 'application/octet-stream',
      },
    ])(
      'публикует исходные байты $filename под новым именем',
      async ({ filename, bytes, type }) => {
        const id = await uploadFile(bytes, filename);
        const path = await publish(id);
        expect(path).toMatch(
          new RegExp(`^/uploads/${directory}/[a-f0-9-]{36}\\.[a-z]+$`),
        );
        expect(path).not.toContain(id);
        await request(api.server)
          .get(path)
          .expect('Content-Type', type)
          .expect('Content-Length', String(bytes.length))
          .expect(200, bytes);
      },
    );

    it('принимает файл больше 5 МиБ и возвращает его целиком', async () => {
      const bytes = Buffer.alloc(5 * 1024 * 1024 + 1, 0xab);
      const path = await publish(await uploadFile(bytes, 'large.bin'));
      await request(api.server).get(path).expect(200, bytes);
    });
  });

  describe('Доступ к загрузке', () => {
    it('не выдаёт файл по ID даже владельцу до и после сохранения', async () => {
      const id = await uploadFile();
      const read = () =>
        request(api.server)
          .get(`/files/${id}`)
          .auth(actors.admin.token, { type: 'bearer' });
      await read().expect(404);
      await publish(id);
      await read().expect(404);
      await request(api.server).get(`/files/${id}`).expect(404);
    });

    it('не раздаёт приватный каталог по HTTP', async () => {
      const id = await uploadFile();
      await request(api.server)
        .get(`/${await privatePath(id)}`)
        .expect(404);
    });

    it('отказывает в публикации чужой загрузки', async () => {
      const response = await upload('user')
        .attach('file', PNG_IMAGE, 'portrait.png')
        .expect(201);
      const { id } = response.body as { id: string };
      await expect(tryPublish(id)).resolves.toBeNull();
      await access(await privatePath(id));
    });

    it('не публикует отсутствующий на диске файл', async () => {
      const id = await uploadFile();
      await rm(await privatePath(id));
      await expect(tryPublish(id)).resolves.toBeNull();
    });

    it('при одновременном сохранении использует ID ровно один раз', async () => {
      const id = await uploadFile();
      const original = await privatePath(id);
      const paths = await Promise.all([tryPublish(id), tryPublish(id)]);
      expect(paths).toEqual(expect.arrayContaining([null, expect.any(String)]));
      const path = paths.find((value) => value !== null);
      if (!path) throw new Error('Оба запроса отклонены');
      await request(api.server).get(path).expect(200, PNG_IMAGE);
      await expect(access(original)).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(tryPublish(id)).resolves.toBeNull();
    });

    it('при ошибке COMMIT удаляет новую копию и оставляет загрузку для повтора', async () => {
      const fileId = await uploadFile();
      let copy = '';
      await expect(
        files.withUpload(
          { fileId, ownerId: actors.admin.id, directory },
          async (manager, path) => {
            copy = path;
            await access(path.slice(1));
            // Отложенная проверка сработает после успешного выхода из callback.
            await manager.query(`
              CREATE TEMP TABLE test_publish (id int UNIQUE DEFERRABLE INITIALLY DEFERRED) ON COMMIT DROP;
              INSERT INTO test_publish VALUES (1), (1);
            `);
            return path;
          },
        ),
      ).rejects.toMatchObject({ code: '23505' });
      await expect(access(copy.slice(1))).rejects.toMatchObject({
        code: 'ENOENT',
      });
      await request(api.server).get(copy).expect(404);
      const path = await publish(fileId);
      await request(api.server).get(path).expect(200, PNG_IMAGE);
    });
  });

  it('очистка удаляет только просроченные загрузки и безопасна при повторе', async () => {
    const expired = await uploadFile();
    const permanent = await publish(await uploadFile());
    const fresh = await uploadFile();
    const path = await privatePath(expired);
    await access(path);
    await api.db
      .getRepository(TemporaryFile)
      .update(expired, { expiresAt: new Date(0) });
    await expect(tryPublish(expired)).resolves.toBeNull();
    expect(await cleanupFiles(api.db)).toBe(1);
    await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await cleanupFiles(api.db)).toBe(0);
    await request(api.server).get(permanent).expect(200, PNG_IMAGE);
    await request(api.server)
      .get(await publish(fresh))
      .expect(200, PNG_IMAGE);
  });

  it('публикует в OpenAPI бинарную загрузку и общую схему ошибок', async () => {
    const response = await request(api.server).get('/api-json').expect(200);
    expect(response.body).toHaveProperty(
      ['paths', '/files', 'post', 'requestBody', 'content'],
      {
        'multipart/form-data': {
          schema: { $ref: '#/components/schemas/UploadFileDto' },
        },
      },
    );
    expect(response.body).toMatchObject({
      components: {
        schemas: {
          UploadFileDto: {
            required: ['file'],
            properties: { file: { type: 'string', format: 'binary' } },
          },
          UploadedFileDto: { required: ['id', 'expiresAt'] },
          ApiErrorDto: { required: ['status', 'message', 'violations'] },
        },
      },
      paths: {
        '/files': { post: { security: [{ bearer: [] }] } },
      },
    });
    expect(response.body).not.toHaveProperty(['paths', '/files/{id}']);
  });
});
