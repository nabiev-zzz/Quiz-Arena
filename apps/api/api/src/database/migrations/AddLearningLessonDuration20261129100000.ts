import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLearningLessonDuration20261129100000 implements MigrationInterface {
  name = 'AddLearningLessonDuration20261129100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE learning_attempts
      ADD COLUMN IF NOT EXISTS "lessonDurationSeconds" INTEGER NOT NULL DEFAULT 0
    `);
  }

  public async down(): Promise<void> {
    // Preserve existing learning history; rollback is intentionally non-destructive.
  }
}
