import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('learning_plans')
@Index('IDX_learning_plans_user_active', ['userId', 'isActive'])
export class LearningPlan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'varchar', length: 160 }) title: string;
  @Column({ type: 'varchar', length: 500, default: '' }) goal: string;
  @Column({ type: 'integer', default: 30 }) dailyMinutes: number;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) tasks: Array<{ id: string; subjectId: string; subjectName: string; topicId: string; topicName: string; day: string; completedAt?: string }>;
  @Column({ type: 'boolean', default: true }) isActive: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}
