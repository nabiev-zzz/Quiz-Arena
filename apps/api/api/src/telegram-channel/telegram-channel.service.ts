import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const SENT_TTL_SECONDS = 4 * 60 * 60;
const NEXT_DUE_TTL_SECONDS = 30 * 24 * 60 * 60;
const LOCK_TTL_SECONDS = 45;

const SCHEDULED_RECOMMENDATIONS = [
  { message: 'Katta natijalar bir kunda emas, har kuni qilingan kichik qadamlardan boshlanadi. Bugun kechagidan bir qadam oldinga yuring. 💪', feature: '🧠 Biror mavzu tushunarsiz bo‘lsa, AI Ustozdan sodda izoh so‘rang.', action: 'AI Ustoz bilan o‘rganishni boshlash' },
  { message: 'Bilim — o‘zingizga qiladigan eng foydali sarmoya. Bugun 10 daqiqa o‘rganing, ertaga natijasini ko‘rasiz. 📚', feature: '📖 Fanlar va mavzular bo‘yicha darslardan birini davom ettiring.', action: 'Darslarni ko‘rish' },
  { message: 'G‘alaba avval o‘z ustingizdan qozoniladi: bahona o‘rniga harakatni tanlang. Siz uddalaysiz! ⚡', feature: '📝 Qisqa test yechib, bugungi bilimingizni tekshirib ko‘ring.', action: 'Testni boshlash' },
  { message: 'Mukammal vaqtni kutmang. Boshlash uchun eng yaxshi vaqt — hozir. Bitta mavzu, bitta test, bitta yangi yutuq. 🚀', feature: '🎯 Smart Practice xatolaringiz ustida qayta ishlab, bilimni mustahkamlashga yordam beradi.', action: 'Smart Practice’ni sinash' },
  { message: 'Har bir xato — nimani yaxshilash kerakligini ko‘rsatadigan tajriba. Xatodan qo‘rqmang, undan o‘rganing. 🌱', feature: '📄 O‘quv hujjatingizni yuklab, uning asosida test savollari tayyorlang.', action: 'Hujjatdan test yaratish' },
  { message: 'Bugungi intizom ertangi erkinlikdir. Rejangizdagi kichik vazifani hoziroq bajaring. 🎯', feature: '⚡ Battle’da bilimlaringizni boshqa ishtirokchilar bilan sinang.', action: 'Battle’ga kirish' },
  { message: 'Boshqalar bilan emas, kechagi o‘zingiz bilan bellashing. Har kuni ozgina o‘sish ham katta yutuq. 🏆', feature: '🏆 Reyting va natijalaringiz orqali o‘sishingizni kuzatib boring.', action: 'Reytingni ko‘rish' },
  { message: 'Orzular reja bilan, rejalar esa amaliyot bilan ro‘yobga chiqadi. Bugun bilim uchun vaqt ajrating. ✨', feature: '📅 Kunlik vazifalardan bittasini bajaring — muntazamlik katta natija beradi.', action: 'Bugungi vazifalarni ko‘rish' },
  { message: 'Qiyin savol oldingizmi? Demak, o‘sish imkoniyati keldi. Shoshilmang, fikrlang va yana urinib ko‘ring. 🧠', feature: '🤝 Hamjamiyatda boshqa bilimga qiziquvchilar bilan fikr almashing.', action: 'Hamjamiyatga qo‘shilish' },
  { message: 'Bir soatlik diqqat ko‘pincha bir kunlik xavotirdan kuchliroq. Chalg‘ituvchilarni chetga suring va maqsadga yaqinlashing. 🔥', feature: '👤 Profilingizdagi yutuqlar va o‘quv natijalarini ko‘rib, keyingi maqsadni belgilang.', action: 'Profilimni ochish' },
  { message: 'O‘zingizga ishoning, lekin faqat ishonch bilan cheklanib qolmang — uni harakat bilan isbotlang. 💜', feature: '🧠 AI Ustozga bugun o‘rganmoqchi bo‘lgan mavzuingizni yozing.', action: 'Savol berish' },
  { message: 'Bugun o‘rgangan bitta yangi narsangiz ertaga katta imkoniyat eshigini ochishi mumkin. O‘rganishda davom eting. 🌟', feature: '📚 O‘quv rejangizdan keyingi mavzuni tanlang va bosqichma-bosqich davom eting.', action: 'O‘quv bo‘limini ochish' },
  { message: 'Kuchli raqib sizni to‘xtatmaydi — yanada kuchli bo‘lishga undaydi. Bilimingizni sinab ko‘ring! ⚔️', feature: '⚔️ Do‘stingizni Battle’ga taklif qiling va bilimda kim kuchli ekanini aniqlang.', action: 'Bellashuvni boshlash' },
  { message: 'Natija darhol ko‘rinmasa ham, mehnat bekor ketmaydi. Sabr, takror va qat’iyat — muvaffaqiyat kaliti. 🌿', feature: '🔁 Smart Practice’da avval xato qilgan savollaringizni yana mashq qiling.', action: 'Qayta mashq qilish' },
  { message: 'Maqsadingizni eslang. Nima uchun boshlaganingizni unutmang. Bugun ham bir qadam tashlang. 🧭', feature: '📈 O‘z natijalaringizni tekshirib, keyingi kichik maqsadingizni belgilang.', action: 'Natijalarni ko‘rish' },
  { message: 'Har bir chempion bir paytlar boshlovchi bo‘lgan. Sizning navbatingiz — bugun boshlash! 🥇', feature: '📝 O‘zingizga mos mavzudan test tanlang va bilim darajangizni aniqlang.', action: 'Testlarni ko‘rish' },
  { message: 'Bilim ulashilgan sari ko‘payadi. Do‘stingizni ham chaqiring — birga o‘rganish yanada maroqli! 🤝', feature: '👥 ZELQEN CORE hamjamiyatida do‘stlaringiz bilan birga o‘rganing.', action: 'Hamjamiyatni ochish' },
  { message: 'Kichik qadamni bugun tashlang. Ertangi ishonchingiz bugungi harakatingizdan boshlanadi. 🌱', feature: '🎨 Profilingizni sozlang, yutuqlaringizni jamlang va o‘z uslubingizni yarating.', action: 'Profilni sozlash' },
];

const RELEASE_LOCK_SCRIPT = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

export function getTashkentThreeHourSlot(now = Date.now()): number {
  return Math.floor((now + TASHKENT_OFFSET_MS) / THREE_HOURS_MS);
}

export function getScheduledRecommendation(slot: number): { message: string; feature: string; action: string } {
  const index = ((slot % SCHEDULED_RECOMMENDATIONS.length) + SCHEDULED_RECOMMENDATIONS.length) % SCHEDULED_RECOMMENDATIONS.length;
  return SCHEDULED_RECOMMENDATIONS[index];
}

export function getMotivationalMessage(slot: number): string {
  return getScheduledRecommendation(slot).message;
}

@Injectable()
export class TelegramChannelService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramChannelService.name);
  private readonly token: string;
  private readonly channelId: string;
  private readonly appUrl: string;
  private readonly prefix: string;
  private readonly redis: Redis;
  private enabled = false;
  private scheduler: ReturnType<typeof setInterval> | undefined;
  private busy = false;

  constructor(private readonly config: ConfigService) {
    this.token = this.config.get<string>('TELEGRAM_CHANNEL_BOT_TOKEN')?.trim() || '';
    this.channelId = this.config.get<string>('TELEGRAM_CHANNEL_ID')?.trim() || '@zelqencore';
    this.appUrl = this.config.get<string>('ZELQEN_APP_URL')?.trim() || 'https://quiz-arena-website-production.up.railway.app/app/';
    this.prefix = this.config.get<string>('ZELQEN_TELEGRAM_PREFIX')?.trim()
      || `zelqen-core:${process.env.NODE_ENV || 'production'}:telegram`;
    const url = this.config.get<string>('REDIS_URL')?.trim() || this.config.get<string>('VALKEY_URL')?.trim();
    const host = this.config.get<string>('VALKEY_HOST')?.trim();
    this.enabled = Boolean(this.token && (url || host));
    const options = {
      lazyConnect: true,
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      retryStrategy: (times: number) => times > 2 ? null : Math.min(times * 250, 1000),
    };
    this.redis = url ? new Redis(url, options) : new Redis({
      host: host || '127.0.0.1',
      port: Number(this.config.get<string>('VALKEY_PORT') || 6379),
      password: this.config.get<string>('VALKEY_PASSWORD') || undefined,
      ...options,
    });
    this.redis.on('error', (error) => this.logger.warn(`Telegram kanal Redis aloqasi uzildi: ${error.message}`));
  }

  async onModuleInit(): Promise<void> {
    if (!this.token) {
      this.logger.warn('TELEGRAM_CHANNEL_BOT_TOKEN sozlanmagan; kanal postlari o‘chirildi.');
      return;
    }
    if (!this.enabled) {
      this.logger.error('Telegram kanal jadvali uchun umumiy Redis/Valkey ulanishi kerak; avtomatik postlar ishga tushmadi.');
      return;
    }
    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      await this.redis.ping();
      this.scheduler = setInterval(() => void this.publishScheduledMotivation(), 60_000);
      this.scheduler.unref?.();
      this.logger.log('ZELQEN CORE Telegram kanali: 3 soatlik motivatsion jadval tayyor.');
      void this.publishScheduledMotivation();
    } catch (error) {
      this.enabled = false;
      this.logger.error(`Telegram kanal jadvali ishga tushmadi: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.scheduler) clearInterval(this.scheduler);
    if (this.redis.status === 'ready') await this.redis.quit();
    else this.redis.disconnect();
  }

  private async publishScheduledMotivation(): Promise<void> {
    if (!this.enabled || this.busy || this.redis.status !== 'ready') return;
    this.busy = true;
    const lockKey = `${this.prefix}:motivation-lock`;
    const nextDueKey = `${this.prefix}:motivation-next-due`;
    const lockToken = randomUUID();
    let ownsLock = false;
    try {
      const lock = await this.redis.set(lockKey, lockToken, 'EX', LOCK_TTL_SECONDS, 'NX');
      if (lock !== 'OK') return;
      ownsLock = true;

      const now = Date.now();
      const storedDue = Number(await this.redis.get(nextDueKey));
      let nextDue = Number.isFinite(storedDue) && storedDue > 0 ? storedDue : 0;

      // Recover the previous send time from the sent-key TTL when upgrading from
      // the original slot-based scheduler, so a deployment does not cause an
      // early second post.
      if (!nextDue) {
        const currentSlot = getTashkentThreeHourSlot(now);
        for (const previousSlot of [currentSlot, currentSlot - 1]) {
          const ttl = await this.redis.ttl(`${this.prefix}:sent:${previousSlot}`);
          if (ttl > 0) {
            const sentAt = now - (SENT_TTL_SECONDS - ttl) * 1000;
            nextDue = sentAt + THREE_HOURS_MS;
            break;
          }
        }
        if (!nextDue) nextDue = now;
        await this.redis.set(nextDueKey, String(nextDue), 'EX', NEXT_DUE_TTL_SECONDS);
      }

      if (now < nextDue) return;

      const slot = getTashkentThreeHourSlot(now);
      const sentKey = `${this.prefix}:sent:${slot}`;
      const sentTtl = await this.redis.ttl(sentKey);
      if (sentTtl > 0) {
        const sentAt = now - (SENT_TTL_SECONDS - sentTtl) * 1000;
        await this.redis.set(nextDueKey, String(sentAt + THREE_HOURS_MS), 'EX', NEXT_DUE_TTL_SECONDS);
        return;
      }

      const recommendation = getScheduledRecommendation(slot);
      const text = [
        '💜 <b>ZELQEN CORE</b>',
        '',
        recommendation.message,
        '',
        recommendation.feature,
        `<a href="${this.appUrl}">${recommendation.action}</a>`,
        '',
        '🎁 <b>Do‘stlaringizni taklif qiling va pul mukofoti oling!</b>',
        '💰 Har bir tasdiqlangan yangi obuna uchun 200 so‘m.',
        '🔗 Shaxsiy havolangizni botdan oling va do‘stlaringizga yuboring.',
        '💳 10 000 so‘mdan boshlab pul yechish mumkin.',
        '🤖 Referral bot: <a href="https://t.me/Zelqencorerefbot">@Zelqencorerefbot</a>',
      ].join('\n');
      if (await this.sendMessage(text)) {
        const sentAt = Date.now();
        await this.redis.set(sentKey, String(sentAt), 'EX', SENT_TTL_SECONDS);
        await this.redis.set(nextDueKey, String(sentAt + THREE_HOURS_MS), 'EX', NEXT_DUE_TTL_SECONDS);
        this.logger.log(`ZELQEN CORE Telegram motivatsion posti yuborildi (slot ${slot}); keyingisi 3 soatdan keyin.`);
      }
    } catch (error) {
      this.logger.warn(`Telegram motivatsion posti yuborilmadi: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
    } finally {
      if (ownsLock) await this.redis.eval(RELEASE_LOCK_SCRIPT, 1, lockKey, lockToken).catch(() => undefined);
      this.busy = false;
    }
  }

  async publishAnnouncementOnce(eventId: string, title: string, body: string): Promise<boolean> {
    const normalizedId = eventId.trim().replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 120);
    if (!normalizedId) return false;
    if (this.enabled && this.redis.status === 'ready') {
      const key = `${this.prefix}:announcement:${normalizedId}`;
      try {
        const claimed = await this.redis.set(key, 'sending', 'EX', 30 * 24 * 60 * 60, 'NX');
        if (claimed !== 'OK') return true;
        const sent = await this.publishAnnouncement(title, body);
        if (!sent) await this.redis.del(key);
        return sent;
      } catch (error) {
        this.logger.warn(`Telegram e’lonini takrorlanishdan himoyalashda xatolik: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
        return false;
      }
    }
    return this.publishAnnouncement(title, body);
  }

  async publishAnnouncement(title: string, body: string): Promise<boolean> {
    if (!this.token) return false;
    const safeTitle = title.trim().slice(0, 120);
    const safeBody = body.trim().slice(0, 3500);
    if (!safeTitle || !safeBody) return false;
    const formattedBody = safeTitle.includes('imkoniyatlaringizni kashf eting')
      ? `<blockquote>${this.escapeHtml(safeBody)}</blockquote>`
      : this.escapeHtml(safeBody);
    const text = [
      `📢 <b>${this.escapeHtml(safeTitle)}</b>`,
      '',
      formattedBody,
      '',
      `<a href="${this.appUrl}">ZELQEN CORE ilovasini ochish</a>`,
    ].join('\n');
    return this.sendMessage(text);
  }

  private escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  private async sendMessage(text: string): Promise<boolean> {
    if (!this.token) return false;
    try {
      const response = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: this.channelId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: false,
          reply_markup: {
            inline_keyboard: [
              [{ text: '📲 ZELQEN CORE’ni ochish', url: this.appUrl }],
              [{ text: '🎁 Do‘st taklif qilish va mukofot olish', url: 'https://t.me/Zelqencorerefbot' }],
            ],
          },
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const result = await response.json().catch(() => null) as { ok?: boolean } | null;
      if (!response.ok || !result?.ok) {
        this.logger.warn(`Telegram kanal API javobi muvaffaqiyatsiz (HTTP ${response.status}).`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(`Telegram kanaliga ulanish xatosi: ${error instanceof Error ? error.message : 'noma’lum xato'}`);
      return false;
    }
  }
}
