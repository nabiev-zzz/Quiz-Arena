
import {
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

import { User } from '../../users/entities/user.entity';

export type AiTutorMessageRole = 'user' | 'assistant';

@Entity('ai_tutor_messages')
@Index('IDX_ai_tutor_messages_user_created', ['userId', 'createdAt'])
@Index('IDX_ai_tutor_messages_user_mode_topic_created', ['userId', 'tutorMode', 'topicId', 'createdAt'])
export class AiTutorMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'uuid',
  })
  userId: string;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'userId',
  })
  user: User;

  @Column({
    type: 'varchar',
    length: 20,
  })
  role: AiTutorMessageRole;

  @Column({ type: 'varchar', length: 12, default: 'general' })
  tutorMode: 'general' | 'topic';

  @Column({ type: 'varchar', length: 80, nullable: true })
  subjectId: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  subjectName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  topicId: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  topicName: string | null;

  @Column({
    type: 'text',
  })
  content: string;

  @Column({ type: 'uuid', nullable: true })
  generationJobId: string | null;

  @CreateDateColumn({
    type: 'timestamptz',
  })
  createdAt: Date;
}
