import { access, mkdir, readFile, rename, rmdir } from 'node:fs/promises';
import request from 'supertest';
import { cleanupFiles } from '../../src/files/commands/cleanup-files.command';
import { MediaFile } from '../../src/files/entities/media-file.entity';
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

  beforeAll(async () => {
    api = await startApi();
    actors = await createActors(api);
  });

  afterAll(async () => {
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

  async function privatePath(id: string) {
    const file = await api.db.getRepository(MediaFile).findOneByOrFail({ id });
    return file.path;
  }

  describe('POST /files', () => {
    it('проверяет сессию до чтения файла', async () => {
      await request(api.server).post('/files').expect(401);
    });

    it('отказывает гостю даже при корректной форме загрузки', async () => {
      await upload('guest').attach('file', PNG_IMAGE, 'photo.png').expect(403, {
        status: 403,
        message: 'Access denied',
        violations: {},
      });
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

    it.each([
      { role: 'guest', status: 403, message: 'Access denied' },
      { role: 'user', status: 415, message: 'Ожидается multipart/form-data' },
      { role: 'admin', status: 415, message: 'Ожидается multipart/form-data' },
    ] as const)(
      'отклоняет JSON от $role со статусом $status',
      async ({ role, status, message }) => {
        await upload(role)
          .send({ file: 'photo.png' })
          .expect(status, { status, message, violations: {} });
      },
    );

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

    it('сохраняет файл больше 5 МиБ целиком', async () => {
      const bytes = Buffer.alloc(5 * 1024 * 1024 + 1, 0xab);
      const path = await privatePath(await uploadFile(bytes, 'large.bin'));
      expect((await readFile(path)).equals(bytes)).toBe(true);
    });
  });

  describe('Доступ к загрузке', () => {
    it('не выдаёт файл по ID даже владельцу', async () => {
      const id = await uploadFile();
      await request(api.server)
        .get(`/files/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(404);
      await request(api.server).get(`/files/${id}`).expect(404);
    });

    it('не раздаёт приватный каталог по HTTP', async () => {
      const id = await uploadFile();
      await request(api.server)
        .get(`/${await privatePath(id)}`)
        .expect(404);
    });
  });

  it('очистка удаляет только просроченные загрузки и безопасна при повторе', async () => {
    const expired = await uploadFile();
    const freshPath = await privatePath(await uploadFile());
    const path = await privatePath(expired);
    await access(path);
    await api.db
      .getRepository(MediaFile)
      .update(expired, { expiresAt: new Date(0) });
    expect(await cleanupFiles(api.db)).toBe(1);
    await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await cleanupFiles(api.db)).toBe(0);
    await access(freshPath);
  });

  it('после ошибки очистка удаляет остальные файлы и оставляет проблемный для повтора', async () => {
    const first = await uploadFile();
    const second = await uploadFile();
    const firstPath = await privatePath(first);
    const secondPath = await privatePath(second);
    const uploads = api.db.getRepository(MediaFile);
    await uploads.update(first, { expiresAt: new Date(0) });
    await uploads.update(second, { expiresAt: new Date(1000) });

    // Удаление каталога вместо файла завершится ошибкой даже под root.
    const backup = `${firstPath}.bak`;
    await rename(firstPath, backup);
    await mkdir(firstPath);
    try {
      await expect(cleanupFiles(api.db)).rejects.toThrow(AggregateError);
      await expect(access(secondPath)).rejects.toMatchObject({
        code: 'ENOENT',
      });
    } finally {
      await rmdir(firstPath);
      await rename(backup, firstPath);
    }

    expect(await cleanupFiles(api.db)).toBe(1);
    await expect(access(firstPath)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await cleanupFiles(api.db)).toBe(0);
  });

  it('очистка пропускает занятую загрузку и удаляет остальные просроченные файлы', async () => {
    const id = await uploadFile();
    const path = await privatePath(id);
    const first = await uploadFile();
    const second = await uploadFile();
    const firstPath = await privatePath(first);
    const secondPath = await privatePath(second);
    const uploads = api.db.getRepository(MediaFile);
    await uploads.update(id, { expiresAt: new Date(0) });
    await uploads.update([first, second], { expiresAt: new Date(1000) });
    await api.db.transaction(async (manager) => {
      await manager.findOneOrFail(MediaFile, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      expect(await cleanupFiles(api.db)).toBe(2);
      await expect(access(firstPath)).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(access(secondPath)).rejects.toMatchObject({
        code: 'ENOENT',
      });
      await access(path);
    });
    expect(await cleanupFiles(api.db)).toBe(1);
    await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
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
