import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class AiTtsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60000)
  text: string;

  @IsOptional()
  @IsString()
  @IsIn(['grok', 'gemini'])
  provider?: 'grok' | 'gemini';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  voice?: string;

  @IsOptional()
  @IsString()
  @IsIn(['uz', 'ru', 'en'])
  language?: 'uz' | 'ru' | 'en';
}
