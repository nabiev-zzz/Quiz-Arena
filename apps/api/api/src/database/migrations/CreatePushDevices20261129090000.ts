import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePushDevices20261129090000 implements MigrationInterface {
  name = 'CreatePushDevices20261129090000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS push_devices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        "expoPushToken" varchar(255) NOT NULL UNIQUE,
        enabled boolean NOT NULL DEFAULT true,
        "directMessagesEnabled" boolean NOT NULL DEFAULT true,
        "tasksEnabled" boolean NOT NULL DEFAULT true,
        "contentEnabled" boolean NOT NULL DEFAULT true,
        "battleEnabled" boolean NOT NULL DEFAULT true,
        "lastBattleReminderAt" timestamptz NOT NULL DEFAULT now(),
        "lastDailyTaskDate" varchar(10),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_push_devices_user" ON push_devices ("userId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_push_devices_battle_due" ON push_devices (enabled, "battleEnabled", "lastBattleReminderAt")`);
  }
  public async down(): Promise<void> {
    // Keep device registrations during rollback; no destructive data removal.
  }
}
