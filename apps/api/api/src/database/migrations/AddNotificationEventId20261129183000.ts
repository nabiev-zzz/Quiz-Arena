import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotificationEventId20261129183000 implements MigrationInterface {
  name = 'AddNotificationEventId20261129183000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE user_notifications ADD COLUMN IF NOT EXISTS "eventId" varchar(120)`);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_notifications_user_event" ON user_notifications ("userId", "eventId") WHERE "eventId" IS NOT NULL`);
  }

  public async down(): Promise<void> {
    // Keep event identifiers and notification history during rollback.
  }
}
