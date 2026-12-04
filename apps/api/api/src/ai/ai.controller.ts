
import {
  Body,
  Controller,
  BadRequestException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Param,
  Query,
  Request,
  Res,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { AiTutorService } from './ai-tutor.service';
import { AiTtsService } from './ai-tts.service';
import { AiTtsDto } from './dto/ai-tts.dto';
import { SupportAiService } from './support-ai.service';
import { SupportAiMessageDto } from './dto/support-ai-message.dto';
import { GenerateQuestionsDto } from './dto/generate-questions.dto';
import { AiTutorMessageDto } from './dto/ai-tutor-message.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AiGenerationQueueService } from './queue/ai-generation-queue.service';

interface AuthenticatedRequest {
  user: {
    id: string;
  };
}

@Controller('api/ai')
export class AiController {
  constructor(
    private readonly aiTutorService: AiTutorService,
    private readonly aiTtsService: AiTtsService,
    private readonly supportAiService: SupportAiService,
    private readonly aiQueue: AiGenerationQueueService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('generate')
  async generateQuestions(@Request() request: AuthenticatedRequest, @Body() body: GenerateQuestionsDto) {
    return this.aiQueue.enqueue({
      userId: request.user.id,
      jobType: 'ai_generate',
      payload: body as unknown as Record<string, unknown>,
      idempotencyKey: `generate:${JSON.stringify(body)}`,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get('jobs/:jobId')
  getAiJobStatus(@Request() request: AuthenticatedRequest, @Param('jobId') jobId: string) {
    return this.aiQueue.getStatus(request.user.id, jobId);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('support/chat')
  async sendSupportMessage(@Request() request: AuthenticatedRequest, @Body() body: SupportAiMessageDto) {
    return this.supportAiService.reply(request.user.id, body.message, body.language ?? 'uz', body.history ?? []);
  }

  @UseGuards(JwtAuthGuard)
  @Get('tutor/progress')
  async getTutorProgress(@Request() request: AuthenticatedRequest) {
    return this.aiTutorService.getStudentProgress(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('tutor/chat')
  async sendTutorMessage(
    @Request() request: AuthenticatedRequest,
    @Body() body: AiTutorMessageDto,
  ) {
    return this.aiTutorService.enqueueMessage(
      request.user.id,
      body.message,
      body.language ?? 'uz',
      {
        tutorMode: body.tutorMode ?? 'general',
        subjectId: body.subjectId,
        subjectName: body.subjectName,
        topicId: body.topicId,
        topicName: body.topicName,
        topicDescription: body.topicDescription,
      },
    );
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('tutor/topic/complete')
  async completeTutorTopic(
    @Request() request: AuthenticatedRequest,
    @Body() body: { subjectId?: string; topicId?: string },
  ) {
    return this.aiTutorService.completeTopicLesson(request.user.id, body.subjectId, body.topicId);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('tutor/transcribe')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 12 * 1024 * 1024 } }))
  transcribeTutorAudio(@UploadedFile() file: { buffer: Buffer; originalname: string; mimetype: string }, @Body() body: { language?: string }) {
    if (!file?.buffer) throw new BadRequestException('Ovoz fayli yuborilmadi.');
    const language = ['uz','ru','en'].includes(String(body.language)) ? String(body.language) : 'uz';
    return this.aiTutorService.transcribeAudio(file.buffer, file.originalname, file.mimetype, language);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('tts')
  async synthesizeTutorAudio(@Body() body: AiTtsDto, @Res() response: Response) {
    const result = await this.aiTtsService.synthesize(body);
    response.setHeader('Content-Type', result.mimeType);
    response.setHeader('Content-Length', String(result.audio.length));
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-TTS-Provider', result.provider);
    response.status(HttpStatus.OK).send(result.audio);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('tutor/speech')
  async tutorSpeech(@Body() body: { text?: string; voice?: string; language?: 'uz' | 'ru' | 'en' }) {
    const language = ['uz', 'ru', 'en'].includes(String(body.language)) ? body.language! : 'uz';
    const audioBase64 = await this.aiTutorService.synthesizeSpeech(
      String(body.text ?? ''),
      String(body.voice ?? 'nova'),
      language,
    );
    return { audioBase64, mimeType: 'audio/mpeg' };
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('tutor/lesson-notes')
  async generateLessonNotes(@Body() body: { subjectName: string; topicName: string; topicDescription?: string; conversation: string; language?: 'uz' | 'ru' | 'en' }) {
    return { content: await this.aiTutorService.generateLessonNotes(body) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('tutor/history')
  async getTutorHistory(
    @Request() request: AuthenticatedRequest,
    @Query('mode') mode?: 'general' | 'topic',
    @Query('subjectId') subjectId?: string,
    @Query('topicId') topicId?: string,
  ) {
    return this.aiTutorService.getHistory(request.user.id, { mode, subjectId, topicId });
  }
}
