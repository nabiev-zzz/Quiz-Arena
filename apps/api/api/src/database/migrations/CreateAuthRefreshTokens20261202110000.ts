import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuthRefreshTokens20261202110000 implements MigrationInterface {
  name = 'CreateAuthRefreshTokens20261202110000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_refresh_tokens" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "familyId" uuid NOT NULL,
        "tokenHash" varchar(64) NOT NULL,
        "tokenVersion" integer NOT NULL DEFAULT 0,
        "expiresAt" timestamptz NOT NULL,
        "usedAt" timestamptz NULL,
        "revokedAt" timestamptz NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auth_refresh_tokens_token_hash"
      ON "auth_refresh_tokens" ("tokenHash")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_refresh_tokens_family_id"
      ON "auth_refresh_tokens" ("familyId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_refresh_tokens_user_id"
      ON "auth_refresh_tokens" ("userId")
    `);
  }

  // Intentionally non-destructive: retain revocation history on rollback.
  async down(): Promise<void> {}
}
