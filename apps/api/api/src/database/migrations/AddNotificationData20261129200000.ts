import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotificationData20261129200000 implements MigrationInterface {
  name = 'AddNotificationData20261129200000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE user_notifications ADD COLUMN IF NOT EXISTS data jsonb`);
    await queryRunner.query(`
      UPDATE user_notifications notification
      SET data = jsonb_build_object('screen', 'chat', 'senderId', message."senderId", 'conversationId', message."conversationId")
      FROM direct_messages message
      WHERE notification.type = 'directMessages'
        AND notification."eventId" = 'dm:' || message.id::text
        AND notification.data IS NULL
    `);
  }
  public async down(): Promise<void> { /* Preserve notification metadata and history. */ }
}
