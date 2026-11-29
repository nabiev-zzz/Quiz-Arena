import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NotificationsService } from './notifications.service';
import { User } from './entities/user.entity';
import { TelegramChannelService } from '../telegram-channel/telegram-channel.service';

interface AuthRequest { user: { id: string } }
@Controller('api/notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService, @InjectRepository(User) private readonly users: Repository<User>, private readonly telegramChannel: TelegramChannelService) {}
  @Get() list(@Request() req: AuthRequest) { return this.notifications.list(req.user.id); }
  @Patch(':id/read') markRead(@Request() req: AuthRequest, @Param('id') id: string) { return this.notifications.markRead(req.user.id, id); }
  @Patch('read-all') markAllRead(@Request() req: AuthRequest) { return this.notifications.markAllRead(req.user.id); }

  @Post('push-token') async registerPushToken(@Request() req: AuthRequest, @Body() body: { token?: string }) {
    if (typeof body?.token !== 'string') throw new BadRequestException('Push token yuborilmadi');
    try { return await this.notifications.registerDevice(req.user.id, body.token); }
    catch { throw new BadRequestException('Push token noto‘g‘ri'); }
  }

  @Delete('push-token') removePushToken(@Request() req: AuthRequest, @Body() body: { token?: string }) {
    if (!body?.token) throw new BadRequestException('Push token yuborilmadi');
    return this.notifications.removeDevice(req.user.id, body.token);
  }

  @Patch('preferences') preferences(@Request() req: AuthRequest, @Body() body: Record<string, unknown>) {
    const allowed = ['enabled', 'directMessagesEnabled', 'tasksEnabled', 'contentEnabled', 'battleEnabled'];
    const input: Record<string, boolean> = {};
    for (const key of allowed) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'boolean') throw new BadRequestException('Bildirishnoma sozlamasi noto‘g‘ri');
        input[key] = body[key] as boolean;
      }
    }
    if (!Object.keys(input).length) throw new BadRequestException('Kamida bitta sozlama yuboring');
    return this.notifications.updateDevicePreferences(req.user.id, input);
  }

  @Post('announcement') async announcement(@Request() req: AuthRequest, @Body() body: { title?: string; body?: string }) {
    const user = await this.users.findOne({ where: { id: req.user.id }, select: { id: true, role: true } });
    if (user?.role !== 'admin') throw new ForbiddenException('Faqat admin e’lon yubora oladi');
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body?.body === 'string' ? body.body.trim().slice(0, 500) : '';
    if (!title || !message) throw new BadRequestException('E’lon sarlavhasi va matnini kiriting');
    const push = await this.notifications.broadcastContent({ title, body: message, data: { screen: 'community' } });
    const telegramPublished = await this.telegramChannel.publishAnnouncement(title, message);
    return { ...push, telegramPublished };
  }
}
