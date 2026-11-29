import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UserFollow } from './entities/user-follow.entity';
import { UserNotification } from './entities/user-notification.entity';
import { PushDevice } from './entities/push-device.entity';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, UserFollow, UserNotification, PushDevice])],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
