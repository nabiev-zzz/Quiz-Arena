import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePersonalizedLearning20261129150000 implements MigrationInterface {
  name = 'CreatePersonalizedLearning20261129150000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS learning_plans (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(160) NOT NULL, goal VARCHAR(500) NOT NULL DEFAULT '', "dailyMinutes" INTEGER NOT NULL DEFAULT 30,
      tasks JSONB NOT NULL DEFAULT '[]'::jsonb, "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_learning_plans_user_active" ON learning_plans ("userId", "isActive")`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS learning_review_schedules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      "subjectId" VARCHAR(100) NOT NULL, "subjectName" VARCHAR(120) NOT NULL, "topicId" VARCHAR(100) NOT NULL,
      "topicName" VARCHAR(160) NOT NULL, "dueAt" TIMESTAMPTZ NOT NULL, repetitions INTEGER NOT NULL DEFAULT 0,
      "intervalDays" INTEGER NOT NULL DEFAULT 1, "lastAccuracy" NUMERIC(5,2) NOT NULL DEFAULT 0,
      "lastReviewedAt" TIMESTAMPTZ NULL, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "UQ_learning_review_user_topic" UNIQUE ("userId", "topicId")
    )`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_learning_review_user_due" ON learning_review_schedules ("userId", "dueAt")`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS learning_notes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), "userId" UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      "subjectId" VARCHAR(80) NOT NULL, "subjectName" VARCHAR(120) NOT NULL, "topicId" VARCHAR(100) NOT NULL,
      "topicName" VARCHAR(160) NOT NULL, content TEXT NOT NULL,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_learning_notes_user_topic" ON learning_notes ("userId", "topicId")`);
  }
  public async down(): Promise<void> { /* Preserve learner data on rollback. */ }
}
