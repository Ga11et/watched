import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TemporaryFiles1798610000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "media_file" RENAME TO "temporary_file";
      DO $$
      BEGIN
        IF EXISTS (SELECT FROM "temporary_file" WHERE "attachment" IS NOT NULL) THEN
          RAISE EXCEPTION 'Move attached files to public storage and update their references before migrating';
        END IF;
      END $$;
      DROP INDEX "media_file_expiry_idx";
      ALTER TABLE "temporary_file" DROP COLUMN "attachment", DROP COLUMN "contentType";
      CREATE INDEX "temporary_file_expiry_idx" ON "temporary_file" ("expiresAt");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "temporary_file_expiry_idx";
      ALTER TABLE "temporary_file" RENAME TO "media_file";
      ALTER TABLE "media_file"
        ADD COLUMN "attachment" text UNIQUE,
        ADD COLUMN "contentType" text NOT NULL DEFAULT 'application/octet-stream';
      ALTER TABLE "media_file" ALTER COLUMN "contentType" DROP DEFAULT;
      CREATE INDEX "media_file_expiry_idx" ON "media_file" ("expiresAt")
        WHERE "attachment" IS NULL;
    `);
  }
}
