import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MediaFiles1798600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "media_file" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "ownerId" uuid REFERENCES "user" ("id") ON DELETE SET NULL,
        "contentType" text NOT NULL,
        "path" text NOT NULL UNIQUE,
        "expiresAt" timestamptz NOT NULL,
        "attachment" text UNIQUE
      );
      CREATE INDEX "media_file_expiry_idx" ON "media_file" ("expiresAt")
        WHERE "attachment" IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "media_file"');
  }
}
