import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserProfileBackground20261129162000 implements MigrationInterface {
  name = 'AddUserProfileBackground20261129162000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS "profileBackground" VARCHAR(40)
    `);
  }

  public async down(): Promise<void> {
    // Profil ko‘rinishi ma’lumotlarini saqlash uchun DROP ishlatilmaydi.
  }
}
