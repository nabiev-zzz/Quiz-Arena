import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTelegramAccountDeletionSessions20261202170000 implements MigrationInterface {
  name = 'AddTelegramAccountDeletionSessions20261202170000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE telegram_bot_auth_sessions
      ADD COLUMN IF NOT EXISTS purpose varchar(24) NOT NULL DEFAULT 'auth'`);
    await queryRunner.query(`ALTER TABLE telegram_bot_auth_sessions
      ADD COLUMN IF NOT EXISTS "userId" uuid`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_telegram_bot_auth_sessions_user_purpose"
      ON telegram_bot_auth_sessions ("userId", purpose, "expiresAt")`);
  }

  public async down(): Promise<void> {
    // Keep authentication and account-deletion session data; rollback is intentionally non-destructive.
  }
}
