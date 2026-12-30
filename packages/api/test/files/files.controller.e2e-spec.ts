import { randomUUID } from 'node:crypto';
import { access, rm } from 'node:fs/promises';
import request from 'supertest';
import { cleanupFiles } from '../../src/files/commands/cleanup-files.command';
import { MediaFile } from '../../src/files/entities/media-file.entity';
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
    const repository = new FilesRepository(api.db.getRepository(MediaFile));
    files = new FilesService(repository, api.db);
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

  function attach(fileId: string, attachment = `test/${randomUUID()}/photo`) {
    return api.db.transaction((manager) =>
      files.attach({ fileId, ownerId: actors.admin.id, attachment }, manager),
    );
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
      'сохраняет и возвращает исходные байты $filename',
      async ({ filename, bytes, type }) => {
        const id = await uploadFile(bytes, filename);
        await attach(id);
        await request(api.server)
          .get(`/files/${id}`)
          .expect('Content-Type', type)
          .expect('Content-Length', String(bytes.length))
          .expect(200, bytes);
      },
    );

    it('принимает файл больше 5 МиБ и возвращает его целиком', async () => {
      const bytes = Buffer.alloc(5 * 1024 * 1024 + 1, 0xab);
      const id = await uploadFile(bytes, 'large.bin');
      await attach(id);
      await request(api.server).get(`/files/${id}`).expect(200, bytes);
    });
  });

  describe('GET /files/:id', () => {
    it('скрывает временную загрузку даже от владельца', async () => {
      const id = await uploadFile();
      await request(api.server)
        .get(`/files/${id}`)
        .auth(actors.admin.token, { type: 'bearer' })
        .expect(404);
    });

    it('не открывает прямой доступ к файлу через его путь на диске', async () => {
      const id = await uploadFile();
      const { path } = await api.db
        .getRepository(MediaFile)
        .findOneByOrFail({ id });
      await request(api.server).get(`/${path}`).expect(404);
      await attach(id);
      await request(api.server).get(`/${path}`).expect(404);
      await request(api.server).get(`/files/${id}`).expect(200, PNG_IMAGE);
    });

    it('возвращает 404 для отсутствующего на диске файла', async () => {
      const id = await uploadFile();
      await attach(id);
      const { path } = await api.db
        .getRepository(MediaFile)
        .findOneByOrFail({ id });
      await rm(path);
      await request(api.server).get(`/files/${id}`).expect(404, {
        status: 404,
        message: 'Файл не найден',
        violations: {},
      });
    });

    it.each([randomUUID(), 'invalid'])(
      'скрывает недоступный ID %s',
      async (id) => {
        await request(api.server).get(`/files/${id}`).expect(404, {
          status: 404,
          message: 'Файл не найден',
          violations: {},
        });
      },
    );

    it('разрешает публичное чтение только после привязки', async () => {
      const id = await uploadFile();
      await attach(id);
      await request(api.server)
        .get(`/files/${id}`)
        .expect('Content-Type', 'image/png')
        .expect('X-Content-Type-Options', 'nosniff')
        .expect('Content-Security-Policy', 'sandbox')
        .expect('Cache-Control', 'no-store')
        .expect(200, PNG_IMAGE);
    });

    it('сохраняет файл закрытым при попытке привязать чужую загрузку', async () => {
      const response = await upload('user')
        .attach('file', PNG_IMAGE, 'portrait.png')
        .expect(201);
      const { id } = response.body as { id: string };
      await expect(attach(id)).resolves.toEqual({ kind: 'unavailable' });
      await request(api.server).get(`/files/${id}`).expect(404);
    });

    it('при одновременной привязке к разным записям разрешает только одну', async () => {
      const id = await uploadFile();
      const results = await Promise.all([attach(id), attach(id)]);
      expect(results.map((result) => result.kind).sort()).toEqual([
        'attached',
        'conflict',
      ]);
      await request(api.server).get(`/files/${id}`).expect(200, PNG_IMAGE);
    });

    it('после снятия привязки закрывает доступ и удаляет файл с диска', async () => {
      const id = await uploadFile();
      const attachment = `test/${randomUUID()}/photo`;
      const { path } = await api.db
        .getRepository(MediaFile)
        .findOneByOrFail({ id });
      await attach(id, attachment);
      const url = `/files/${id}`;
      await request(api.server).get(url).expect(200, PNG_IMAGE);
      await api.db.transaction((manager) => files.detach(attachment, manager));
      await files.removeDetached(url);
      await request(api.server).get(url).expect(404);
      await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });

  it('очистка удаляет только просроченные временные загрузки и безопасна при повторе', async () => {
    const expired = await uploadFile();
    const permanent = await uploadFile();
    const fresh = await uploadFile();
    await attach(permanent);
    const uploads = api.db.getRepository(MediaFile);
    const { path } = await uploads.findOneByOrFail({ id: expired });
    await access(path);
    await uploads.update([expired, permanent], { expiresAt: new Date(0) });
    await expect(attach(expired)).resolves.toEqual({ kind: 'unavailable' });
    expect(await cleanupFiles(api.db)).toBe(1);
    await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await cleanupFiles(api.db)).toBe(0);
    await request(api.server).get(`/files/${permanent}`).expect(200, PNG_IMAGE);
    await attach(fresh);
    await request(api.server).get(`/files/${fresh}`).expect(200, PNG_IMAGE);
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
        '/files/{id}': {
          get: {
            responses: {
              '200': {
                content: {
                  'image/*': { schema: { format: 'binary' } },
                  'application/octet-stream': { schema: { format: 'binary' } },
                },
              },
            },
          },
        },
      },
    });
  });
});
