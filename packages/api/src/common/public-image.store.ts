import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

interface ImageSource {
  readonly path: string;
  readonly contentType: string;
}

export class PublicImageStore {
  private readonly folder: string;
  private readonly prefix: string;

  constructor(directory: string) {
    this.folder = join('uploads', directory);
    this.prefix = `/uploads/${directory}/`;
  }

  async save({ path, contentType }: ImageSource): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    await mkdir(this.folder, { recursive: true });
    await copyFile(path, join(this.folder, name), constants.COPYFILE_EXCL);
    return this.prefix + name;
  }

  async remove(url: string): Promise<void> {
    if (!url.startsWith(this.prefix)) return;
    const name = url.slice(this.prefix.length);
    if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) return;
    await rm(join(this.folder, name), { force: true });
  }
}
