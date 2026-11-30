
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AiTutorMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message: string;

  @IsOptional()
  @IsString()
  @IsIn(['uz', 'ru', 'en'])
  language?: 'uz' | 'ru' | 'en';

  @IsOptional()
  @IsString()
  @IsIn(['general', 'topic'])
  tutorMode?: 'general' | 'topic';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  subjectId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  subjectName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  topicId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  topicName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  topicDescription?: string;
}
