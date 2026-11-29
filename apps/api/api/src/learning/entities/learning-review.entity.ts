import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('learning_review_schedules')
@Index('IDX_learning_review_user_due', ['userId', 'dueAt'])
@Index('UQ_learning_review_user_topic', ['userId', 'topicId'], { unique: true })
export class LearningReviewSchedule {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'varchar', length: 100 }) subjectId: string;
  @Column({ type: 'varchar', length: 120 }) subjectName: string;
  @Column({ type: 'varchar', length: 100 }) topicId: string;
  @Column({ type: 'varchar', length: 160 }) topicName: string;
  @Column({ type: 'timestamptz' }) dueAt: Date;
  @Column({ type: 'integer', default: 0 }) repetitions: number;
  @Column({ type: 'integer', default: 1 }) intervalDays: number;
  @Column({ type: 'numeric', precision: 5, scale: 2, default: 0 }) lastAccuracy: number;
  @Column({ type: 'timestamptz', nullable: true }) lastReviewedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}
