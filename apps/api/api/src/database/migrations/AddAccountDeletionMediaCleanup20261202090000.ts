import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountDeletionMediaCleanup20261202090000 implements MigrationInterface {
  name = 'AddAccountDeletionMediaCleanup20261202090000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS "accountDeletedAt" timestamptz NULL');
    await queryRunner.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS "accountRetentionUntil" timestamptz NULL');
    await queryRunner.query(`
      INSERT INTO users (
        id, "displayName", username, "passwordHash", role, status,
        xp, "rankPoints", "zcBalance", level, "createdAt", "updatedAt"
      ) VALUES (
        '00000000-0000-4000-8000-000000000001',
        'O‘chirilgan akkaunt', 'deleted_system_00000001', '!disabled!',
        'user', 'deleted', 0, 0, 0, 1, now(), now()
      )
      ON CONFLICT (id) DO NOTHING
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_deletion_media_cleanup (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "mediaKey" varchar(500) NOT NULL UNIQUE,
        attempts integer NOT NULL DEFAULT 0,
        "nextAttemptAt" timestamptz NOT NULL DEFAULT now(),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`ALTER TABLE account_deletion_media_cleanup ADD COLUMN IF NOT EXISTS "isPrefix" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_account_deletion_media_cleanup_due"
      ON account_deletion_media_cleanup ("nextAttemptAt", "createdAt")
    `);
    await queryRunner.query(`
      ALTER TABLE auth_email_codes
      DROP CONSTRAINT IF EXISTS auth_email_codes_purpose_check
    `);
    await queryRunner.query(`
      ALTER TABLE auth_email_codes
      ADD CONSTRAINT auth_email_codes_purpose_check
      CHECK (purpose IN ('verify_email', 'password_reset', 'account_deletion'))
    `);
    await queryRunner.query(`
      ALTER TABLE auth_otps
      DROP CONSTRAINT IF EXISTS auth_otps_purpose_check
    `);
    await queryRunner.query(`
      ALTER TABLE auth_otps
      ADD CONSTRAINT auth_otps_purpose_check
      CHECK (purpose IN ('register', 'password_reset', 'phone_login', 'phone_link', 'account_deletion'))
    `);
  }

  public async down(): Promise<void> {
    // Deliberately non-destructive: never drop queued media cleanup or narrow
    // accepted authentication purposes during a rollback.
  }
}
