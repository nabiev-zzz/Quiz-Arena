import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('push_devices')
@Index('UQ_push_devices_expo_token', ['expoPushToken'], { unique: true })
@Index('IDX_push_devices_user', ['userId'])
export class PushDevice {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'varchar', length: 255 }) expoPushToken: string;
  @Column({ type: 'boolean', default: true }) enabled: boolean;
  @Column({ type: 'boolean', default: true }) directMessagesEnabled: boolean;
  @Column({ type: 'boolean', default: true }) tasksEnabled: boolean;
  @Column({ type: 'boolean', default: true }) contentEnabled: boolean;
  @Column({ type: 'boolean', default: true }) battleEnabled: boolean;
  @Column({ type: 'timestamptz', default: () => 'now()' }) lastBattleReminderAt: Date;
  @Column({ type: 'varchar', length: 10, nullable: true }) lastDailyTaskDate: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}
