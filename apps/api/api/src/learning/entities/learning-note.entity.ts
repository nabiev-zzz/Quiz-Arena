import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('learning_notes')
@Index('IDX_learning_notes_user_topic', ['userId', 'topicId'])
export class LearningNote {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) userId: string;
  @Column({ type: 'varchar', length: 80 }) subjectId: string;
  @Column({ type: 'varchar', length: 120 }) subjectName: string;
  @Column({ type: 'varchar', length: 100 }) topicId: string;
  @Column({ type: 'varchar', length: 160 }) topicName: string;
  @Column({ type: 'text' }) content: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}
