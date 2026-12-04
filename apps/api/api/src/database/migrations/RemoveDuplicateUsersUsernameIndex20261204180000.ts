import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The users.username column already has a UNIQUE constraint, which creates
 * its own unique btree index. The original bootstrap migration also created
 * a second non-unique index over the same column. Remove only that redundant
 * index; the uniqueness guarantee and all user data remain untouched.
 */
export class RemoveDuplicateUsersUsernameIndex20261204180000 implements MigrationInterface {
  name = 'RemoveDuplicateUsersUsernameIndex20261204180000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_users_username"');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_users_username" ON users (username)');
  }
}
