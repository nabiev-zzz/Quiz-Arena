import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAiTutorModesAndTopicProgress20261130120000 implements MigrationInterface {
  name = 'AddAiTutorModesAndTopicProgress20261130120000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ai_tutor_messages
      ADD COLUMN IF NOT EXISTS "tutorMode" VARCHAR(12) NOT NULL DEFAULT 'general',
      ADD COLUMN IF NOT EXISTS "subjectId" VARCHAR(80),
      ADD COLUMN IF NOT EXISTS "subjectName" VARCHAR(120),
      ADD COLUMN IF NOT EXISTS "topicId" VARCHAR(100),
      ADD COLUMN IF NOT EXISTS "topicName" VARCHAR(160)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tutor_messages_user_mode_topic_created"
      ON ai_tutor_messages ("userId", "tutorMode", "topicId", "createdAt")
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS ai_tutor_topic_progress (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        "subjectId" VARCHAR(80) NOT NULL,
        "subjectName" VARCHAR(120) NOT NULL,
        "topicId" VARCHAR(100) NOT NULL,
        "topicName" VARCHAR(160) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'started',
        "messageCount" INTEGER NOT NULL DEFAULT 0,
        "startedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "lastActivityAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "completedAt" TIMESTAMPTZ,
        CONSTRAINT "CHK_ai_tutor_topic_progress_status" CHECK (status IN ('started', 'completed')),
        CONSTRAINT "CHK_ai_tutor_topic_progress_message_count" CHECK ("messageCount" >= 0),
        CONSTRAINT "UQ_ai_tutor_topic_progress_user_subject_topic" UNIQUE ("userId", "subjectId", "topicId")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tutor_topic_progress_user_activity"
      ON ai_tutor_topic_progress ("userId", "lastActivityAt")
    `);
  }

  public async down(): Promise<void> {
    // Keep learning conversations and progress; rollback is intentionally non-destructive.
  }
}
