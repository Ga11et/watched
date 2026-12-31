import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropBookComment1798665000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "book" DROP COLUMN "comment"');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "book" ADD COLUMN "comment" text');
  }
}
