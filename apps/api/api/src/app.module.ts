import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health/health.controller';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { BattleModule } from './battle/battle.module';
import { UsersModule } from './users/users.module';
import { LearningModule } from './learning/learning.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { AuthRateLimitGuard } from './auth/auth-rate-limit.guard';

import { CreateUsersTable20261122173000 } from './database/migrations/CreateUsersTable';
import { CreateAiTutorMessages20261122180000 } from './database/migrations/CreateAiTutorMessages';
import { AddAiTutorModesAndTopicProgress20261130120000 } from './database/migrations/AddAiTutorModesAndTopicProgress20261130120000';
import { AddUserProfileFields20261122192000 } from './database/migrations/AddUserProfileFields';
import { AddUserProfileBackground20261129162000 } from './database/migrations/AddUserProfileBackground';
import { AddUserTokenVersion20261202090000 } from './database/migrations/AddUserTokenVersion20261202090000';
import { CreateAuthRefreshTokens20261202110000 } from './database/migrations/CreateAuthRefreshTokens20261202110000';
import { AddAccountDeletionMediaCleanup20261202090000 } from './database/migrations/AddAccountDeletionMediaCleanup20261202090000';
import { RemoveDuplicateUsersUsernameIndex20261204180000 } from './database/migrations/RemoveDuplicateUsersUsernameIndex20261204180000';
import { AddUserRankPoints20261124002500 } from './database/migrations/AddUserRankPoints';
import { AddUserZcBalance20261125230000 } from './database/migrations/AddUserZcBalance';
import { CreateZcTransactions20261126010000 } from './database/migrations/CreateZcTransactions';
import { CreateUserNotifications20261126150000 } from './database/migrations/CreateUserNotifications';
import { AddNotificationEventId20261129183000 } from './database/migrations/AddNotificationEventId20261129183000';
import { AddNotificationData20261129200000 } from './database/migrations/AddNotificationData20261129200000';
import { CreatePushDevices20261129090000 } from './database/migrations/CreatePushDevices20261129090000';
import { CreateCommunitySocial20261126180000 } from './database/migrations/CreateCommunitySocial';
import { AddCommunityClipInteractions20261127050000 } from './database/migrations/AddCommunityClipInteractions20261127050000';
import { CreateCommunityLearningHub20261126210000 } from './database/migrations/CreateCommunityLearningHub';
import { AddCommunityMediaAndStories20261126190000 } from './database/migrations/AddCommunityMediaAndStories';
import { CreateDirectMessages20261126200000 } from './database/migrations/CreateDirectMessages';
import { AddDirectMessageVoice20261128100000 } from './database/migrations/AddDirectMessageVoice';
import { AddDirectMessageIdempotency20261128130000 } from './database/migrations/AddDirectMessageIdempotency';
import { AddDirectMessageModeration20261128150000 } from './database/migrations/AddDirectMessageModeration';
import { CreateZcStoreItems20261126020000 } from './database/migrations/CreateZcStoreItems';
import { CreateDailyTaskProgress20261126030000 } from './database/migrations/CreateDailyTaskProgress';
import { AddZcProfileBadges20261126040000 } from './database/migrations/AddZcProfileBadges';
import { AddBattleMatchRankChanges20261124040000 } from './database/migrations/AddBattleMatchRankChanges';
import { CreateUserFollows20261124070000 } from './database/migrations/CreateUserFollows';
import { CreateLearningAttempts20261124090000 } from './database/migrations/CreateLearningAttempts';
import { AddLearningAttemptReview20261124235000 } from './database/migrations/AddLearningAttemptReview';
import { AddLearningLessonDuration20261129100000 } from './database/migrations/AddLearningLessonDuration20261129100000';
import { CreatePersonalizedLearning20261129150000 } from './database/migrations/CreatePersonalizedLearning20261129150000';
import { CreateLearningQuestionBank20261124200000 } from './database/migrations/CreateLearningQuestionBank';
import { CreateLearningWebSessions20261124210000 } from './database/migrations/CreateLearningWebSessions';
import { CreateUserSubscriptions20261124120000 } from './database/migrations/CreateUserSubscriptions';
import { CreateSubscriptionPayments20261124130000 } from './database/migrations/CreateSubscriptionPayments';
import { AddSubscriptionProviderLifecycle20261124140000 } from './database/migrations/AddSubscriptionProviderLifecycle';
import { CreateAuthOtps20261124150000 } from './database/migrations/CreateAuthOtps';
import { CreateAuthOAuthCodes20261124151000 } from './database/migrations/CreateAuthOAuthCodes';
import { CreateAuthEmailCodes20261124170000 } from './database/migrations/CreateAuthEmailCodes';
import { AddTelegramIdentity20261124190000 } from './database/migrations/AddTelegramIdentity';
import { CreateTelegramBotAuthSessions20261128120000 } from './database/migrations/CreateTelegramBotAuthSessions';
import { AddTelegramAccountDeletionSessions20261202170000 } from './database/migrations/AddTelegramAccountDeletionSessions20261202170000';
import { AddAvatarImageSupport20261124230000 } from './database/migrations/AddAvatarImageSupport';
import { CreateFeatureUsage20261124203000 } from './database/migrations/CreateFeatureUsage';
import { CreateAiGenerationJobs20261125100000 } from './database/migrations/CreateAiGenerationJobs';
import { AddAiTutorGenerationJobLink20261125101000 } from './database/migrations/AddAiTutorGenerationJobLink';
import { AllowSystemAiGenerationJobs20261125102000 } from './database/migrations/AllowSystemAiGenerationJobs';
import { AddAiGenerationJobPriority20261125103000 } from './database/migrations/AddAiGenerationJobPriority';
import { AddAiQueueEnqueuedAt20261125104000 } from './database/migrations/AddAiQueueEnqueuedAt';
import { AllowAdminGrantSubscriptionProvider20261126130000 } from './database/migrations/AllowAdminGrantSubscriptionProvider';
import { CreateBattleMatches20261122210000 } from './battle/database/CreateBattleMatches';
import { CreateBattleQuestions20261122220000 } from './battle/database/CreateBattleQuestions';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'postgres',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_DATABASE ?? 'quiz_arena',
      autoLoadEntities: true,
      synchronize: false,
      migrations: [
        CreateUsersTable20261122173000,
        CreateAiTutorMessages20261122180000,
        AddAiTutorModesAndTopicProgress20261130120000,
        AddUserProfileFields20261122192000,
        AddUserRankPoints20261124002500,
        AddUserZcBalance20261125230000,
        CreateZcTransactions20261126010000,
        CreateUserNotifications20261126150000,
        AddNotificationEventId20261129183000,
        CreatePushDevices20261129090000,
        CreateCommunitySocial20261126180000,
        CreateCommunityLearningHub20261126210000,
        AddCommunityMediaAndStories20261126190000,
        CreateDirectMessages20261126200000,
        AddDirectMessageVoice20261128100000,
        AddDirectMessageIdempotency20261128130000,
        AddDirectMessageModeration20261128150000,
        AddNotificationData20261129200000,
        CreateZcStoreItems20261126020000,
        CreateDailyTaskProgress20261126030000,
        AddZcProfileBadges20261126040000,
        CreateBattleMatches20261122210000,
        CreateBattleQuestions20261122220000,
        AddBattleMatchRankChanges20261124040000,
        CreateUserFollows20261124070000,
        CreateLearningAttempts20261124090000,
        AddLearningAttemptReview20261124235000,
        AddLearningLessonDuration20261129100000,
        CreatePersonalizedLearning20261129150000,
        CreateLearningQuestionBank20261124200000,
        CreateLearningWebSessions20261124210000,
        CreateUserSubscriptions20261124120000,
        CreateSubscriptionPayments20261124130000,
        AddSubscriptionProviderLifecycle20261124140000,
        CreateAuthOtps20261124150000,
        CreateAuthOAuthCodes20261124151000,
        CreateAuthEmailCodes20261124170000,
        AddTelegramIdentity20261124190000,
        CreateTelegramBotAuthSessions20261128120000,
        AddTelegramAccountDeletionSessions20261202170000,
        AddAvatarImageSupport20261124230000,
        CreateFeatureUsage20261124203000,
        CreateAiGenerationJobs20261125100000,
        AddAiTutorGenerationJobLink20261125101000,
        AllowSystemAiGenerationJobs20261125102000,
        AddAiGenerationJobPriority20261125103000,
        AddAiQueueEnqueuedAt20261125104000,
        AllowAdminGrantSubscriptionProvider20261126130000,
        AddCommunityClipInteractions20261127050000,
        AddUserProfileBackground20261129162000,
        AddUserTokenVersion20261202090000,
        CreateAuthRefreshTokens20261202110000,
        AddAccountDeletionMediaCleanup20261202090000,
        RemoveDuplicateUsersUsernameIndex20261204180000,
      ],
      migrationsRun: process.env.AI_WORKER_PROCESS !== 'true',
      migrationsTableName: 'typeorm_migrations',
    }),
    AiModule,
    AuthModule,
    BattleModule,
    UsersModule,
    LearningModule,
    SubscriptionsModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, { provide: APP_GUARD, useClass: AuthRateLimitGuard }],
})
export class AppModule {}
