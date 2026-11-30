import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('ai_tutor_topic_progress')
@Index('UQ_ai_tutor_topic_progress_user_subject_topic', ['userId', 'subjectId', 'topicId'], { unique: true })
@Index('IDX_ai_tutor_topic_progress_user_activity', ['userId', 'lastActivityAt'])
export class AiTutorTopicProgress {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 80 })
  subjectId: string;

  @Column({ type: 'varchar', length: 120 })
  subjectName: string;

  @Column({ type: 'varchar', length: 100 })
  topicId: string;

  @Column({ type: 'varchar', length: 160 })
  topicName: string;

  @Column({ type: 'varchar', length: 16, default: 'started' })
  status: 'started' | 'completed';

  @Column({ type: 'integer', default: 0 })
  messageCount: number;

  @CreateDateColumn({ type: 'timestamptz' })
  startedAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  lastActivityAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;
}
