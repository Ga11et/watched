import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { DataSource } from 'typeorm';
import { getDatabaseOptions } from '../../src/database/database.config';

async function verifyTarget(
  source: DataSource,
  expected: string,
): Promise<void> {
  const [server] = await source.query<{ db: string; project: string }[]>(
    "SELECT current_database() AS db, current_setting('cluster_name') AS project",
  );
  if (server?.db !== expected || server.project !== process.env.TEST_PROJECT) {
    throw new Error('Refusing to modify a database outside this E2E run');
  }
}

export async function createTestDatabase(): Promise<DataSource> {
  const options = getDatabaseOptions();
  if (
    process.env.NODE_ENV !== 'test' ||
    !/^watched-test-\d+-\d+$/.test(process.env.TEST_PROJECT ?? '') ||
    options.host !== 'db' ||
    options.port !== 5432 ||
    options.database !== 'watched_test'
  ) {
    throw new Error(
      'Run API E2E tests with pnpm test from the repository root',
    );
  }

  // Never let TypeORM write to a database before we verify the server.
  const connection = {
    ...options,
    installExtensions: false,
    migrationsRun: false,
    synchronize: false,
    dropSchema: false,
  };
  const database = `watched_test_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({
    ...connection,
    entities: [],
    migrations: [],
  }).initialize();
  try {
    await verifyTarget(admin, options.database);
    await admin.query(`CREATE DATABASE "${database}"`);
  } finally {
    await admin.destroy();
  }

  const db = await new DataSource({ ...connection, database }).initialize();
  try {
    await verifyTarget(db, database);
    await db.runMigrations();
    const file = basename(expect.getState().testPath ?? 'E2E');
    process.stdout.write(`[E2E] ${file} → ${database}\n`);
    return db;
  } catch (error) {
    await db.destroy();
    throw error;
  }
}
