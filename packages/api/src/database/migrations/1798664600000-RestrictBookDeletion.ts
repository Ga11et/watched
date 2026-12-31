import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RestrictBookDeletion1798664600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_books"
        DROP CONSTRAINT "user_books_bookId_fkey",
        ADD CONSTRAINT "FK_user_books_book"
          FOREIGN KEY ("bookId") REFERENCES "book" ("id") ON DELETE RESTRICT
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_books"
        DROP CONSTRAINT "FK_user_books_book",
        ADD CONSTRAINT "user_books_bookId_fkey"
          FOREIGN KEY ("bookId") REFERENCES "book" ("id") ON DELETE CASCADE
    `);
  }
}
