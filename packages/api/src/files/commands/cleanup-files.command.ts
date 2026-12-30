import type { DataSource } from 'typeorm';
import db from '../../database/data-source';
import { TemporaryFile } from '../entities/temporary-file.entity';
import { FilesRepository } from '../files.repository';
import { FilesService } from '../files.service';

export function cleanupFiles(db: DataSource): Promise<number> {
  const repository = new FilesRepository(db.getRepository(TemporaryFile));
  return new FilesService(repository, db).deleteExpired();
}

async function run(): Promise<void> {
  await db.initialize();
  try {
    console.log(`Удалено просроченных загрузок — ${await cleanupFiles(db)}`);
  } finally {
    await db.destroy();
  }
}

if (require.main === module) {
  void run().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
