import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserTokenVersion20261202090000 implements MigrationInterface {
  name = 'AddUserTokenVersion20261202090000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "tokenVersion" integer NOT NULL DEFAULT 0
    `);
  }

  // Intentionally non-destructive: rollback must not remove revocation state.
  async down(): Promise<void> {}
}
