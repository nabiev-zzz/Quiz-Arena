import {
  Body,
  Controller,
  Delete,
  Headers,
  Get,
  Patch,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { AuthService } from './auth.service';
import { AccountDeletionService } from './account-deletion.service';
import { AccountDeletionCodeDto } from './dto/account-deletion-code.dto';
import { AccountDeletionWebConfirmDto, AccountDeletionWebRequestDto } from './dto/account-deletion-web.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { TelegramBotVerifyDto } from './dto/telegram-bot-verify.dto';
import { TelegramBotService } from './telegram-bot.service';
import { EmailAuthService } from './email-auth.service';
import { EmailCodeDto, EmailPasswordResetDto, EmailRequestDto } from './dto/email-auth.dto';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import {
  GoogleAuthDto,
  GoogleCodeExchangeDto,
  PasswordResetDto,
  PhoneOtpRequestDto,
  PhoneOtpVerifyDto,
  PhoneRegisterDto,
} from './dto/phone-otp.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RefreshTokenDto } from './dto/refresh-token.dto';

interface AuthenticatedRequest {
  user: { id: string };
}

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly accountDeletion: AccountDeletionService,
    private readonly emailAuthService: EmailAuthService,
    private readonly telegramBotService: TelegramBotService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('email/verification/request')
  requestEmailVerification(@Body() dto: EmailRequestDto) {
    return this.emailAuthService.requestVerification(dto.email);
  }

  @Post('email/verify')
  verifyEmail(@Body() dto: EmailCodeDto) {
    return this.emailAuthService.verifyEmail(dto.email, dto.code);
  }

  @Post('email/password-reset/request')
  requestEmailPasswordReset(@Body() dto: EmailRequestDto) {
    return this.emailAuthService.requestPasswordReset(dto.email);
  }

  @Post('email/password-reset')
  resetEmailPassword(@Body() dto: EmailPasswordResetDto) {
    return this.emailAuthService.resetPassword(dto.email, dto.code, dto.newPassword);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  @Post('logout')
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  listSessions(@Request() request: AuthenticatedRequest) {
    return this.authService.listSessions(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:sessionId')
  revokeSession(
    @Request() request: AuthenticatedRequest,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.authService.revokeSession(request.user.id, sessionId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  logoutAll(@Request() request: AuthenticatedRequest) {
    return this.authService.logoutAll(request.user.id);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('phone/register/request-otp')
  requestRegistrationOtp(@Body() dto: PhoneOtpRequestDto) {
    return this.authService.requestRegistrationOtp(dto.phoneNumber);
  }

  @Post('phone/register')
  registerWithPhone(@Body() dto: PhoneRegisterDto) {
    return this.authService.registerWithPhone(dto);
  }

  @Post('phone/password-reset/request-otp')
  requestPasswordReset(@Body() dto: PhoneOtpRequestDto) {
    return this.authService.requestPasswordReset(dto.phoneNumber);
  }

  @Post('phone/password-reset')
  resetPassword(@Body() dto: PasswordResetDto) {
    return this.authService.resetPassword(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/link/request-otp')
  requestPhoneLink(
    @Request() request: AuthenticatedRequest,
    @Body() dto: PhoneOtpRequestDto,
  ) {
    return this.authService.requestPhoneLink(request.user.id, dto.phoneNumber);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/link')
  linkPhone(
    @Request() request: AuthenticatedRequest,
    @Body() dto: PhoneOtpVerifyDto,
  ) {
    return this.authService.linkPhone(request.user.id, dto.phoneNumber, dto.code);
  }

  @Post('phone/login/request-otp')
  requestPhoneLogin(@Body() dto: PhoneOtpRequestDto) {
    return this.authService.requestPhoneLogin(dto.phoneNumber);
  }

  @Post('phone/login')
  loginWithPhone(@Body() dto: PhoneOtpVerifyDto) {
    return this.authService.loginWithPhone(dto.phoneNumber, dto.code);
  }

  @Post('telegram/bot/session')
  createTelegramBotSession() {
    return this.authService.createTelegramBotSession();
  }

  @Post('telegram/bot/verify')
  verifyTelegramBotCode(@Body() dto: TelegramBotVerifyDto) {
    return this.authService.verifyTelegramBotCode(dto.sessionId, dto.code);
  }

  @Post('telegram/webhook')
  async telegramWebhook(
    @Headers('x-telegram-bot-api-secret-token') secret: string,
    @Body() update: unknown,
  ) {
    await this.telegramBotService.handleUpdate(secret, update);
    return { ok: true };
  }

  @Get('telegram/start')
  async telegramStart(@Res() response: Response) {
    response.redirect(302, await this.authService.getTelegramAuthorizationUrl());
  }

  @Get('telegram/callback')
  async telegramCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    try {
      const appUrl = await this.authService.handleTelegramCallback(code, state);
      response.redirect(302, appUrl);
    } catch {
      response.redirect(302, 'quizarena://auth?error=telegram_sign_in_failed');
    }
  }

  @Post('telegram/exchange')
  exchangeTelegramCode(@Body() dto: GoogleCodeExchangeDto) {
    return this.authService.exchangeGoogleCode(dto.code);
  }

  @Get('google/start')
  async googleStart(@Res() response: Response) {
    response.redirect(302, await this.authService.getGoogleAuthorizationUrl());
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    try {
      const appUrl = await this.authService.handleGoogleCallback(code, state);
      response.redirect(302, appUrl);
    } catch {
      response.redirect(302, 'quizarena://auth?error=google_sign_in_failed');
    }
  }

  @Post('google/exchange')
  exchangeGoogleCode(@Body() dto: GoogleCodeExchangeDto) {
    return this.authService.exchangeGoogleCode(dto.code);
  }

  @Post('google')
  loginWithGoogle(@Body() dto: GoogleAuthDto) {
    return this.authService.loginWithGoogle(dto.idToken);
  }

  @Post('account-deletion/web-code')
  requestAccountDeletionWebCode(@Body() dto: AccountDeletionWebRequestDto) {
    return this.accountDeletion.requestCodeForContact(dto.identifier);
  }

  @Delete('account-deletion/web')
  deleteAccountFromWeb(@Body() dto: AccountDeletionWebConfirmDto) {
    return this.accountDeletion.confirmAndDeleteForContact(dto.identifier, dto.code);
  }

  @UseGuards(JwtAuthGuard)
  @Post('account-deletion/code')
  requestAccountDeletionCode(@Request() request: AuthenticatedRequest) {
    return this.accountDeletion.requestCode(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('account')
  deleteAccount(@Request() request: AuthenticatedRequest, @Body() dto: AccountDeletionCodeDto) {
    return this.accountDeletion.confirmAndDelete(request.user.id, dto.code);
  }

  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  @Post('logout')
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  listSessions(@Request() request: AuthenticatedRequest) {
    return this.authService.listSessions(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:sessionId')
  revokeSession(
    @Request() request: AuthenticatedRequest,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.authService.revokeSession(request.user.id, sessionId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  logoutAll(@Request() request: AuthenticatedRequest) {
    return this.authService.logoutAll(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getProfile(@Request() request: AuthenticatedRequest) {
    return this.authService.getProfile(request.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  updateProfile(
    @Request() request: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(request.user.id, dto);
  }
}
