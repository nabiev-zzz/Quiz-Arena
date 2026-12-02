import { Matches } from 'class-validator';

export class AccountDeletionCodeDto {
  @Matches(/^\d{6}$/, { message: 'Tasdiqlash kodi 6 ta raqamdan iborat bo‘lishi kerak' })
  code: string;
}
