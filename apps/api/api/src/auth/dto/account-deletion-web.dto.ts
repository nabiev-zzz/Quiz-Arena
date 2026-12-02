import { IsString, Length, Matches } from 'class-validator';

export class AccountDeletionWebRequestDto {
  @IsString()
  @Length(3, 255)
  identifier: string;
}

export class AccountDeletionWebConfirmDto extends AccountDeletionWebRequestDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Tasdiqlash kodi 6 ta raqamdan iborat bo‘lishi kerak' })
  code: string;
}
