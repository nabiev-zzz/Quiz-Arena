import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('user_notifications')
@Index('IDX_user_notifications_user_created', ['userId', 'createdAt'])
@Index('UQ_user_notifications_user_event', ['userId', 'eventId'], { unique: true, where: '"eventId" IS NOT NULL' })
export class UserNotification {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'varchar', length: 30 }) type: string;
  @Column({ type: 'varchar', length: 120 }) title: string;
  @Column({ type: 'text' }) body: string;
  @Column({ type: 'jsonb', nullable: true }) data: Record<string, unknown> | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) eventId: string | null;
  @Column({ type: 'boolean', default: false }) isRead: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
