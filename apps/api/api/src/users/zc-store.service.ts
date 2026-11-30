import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from './entities/user.entity';
import { ZcTransaction } from './entities/zc-transaction.entity';
import { ZcStoreItem } from './entities/zc-store-item.entity';

type StoreKind = 'frame' | 'decoration' | 'badge';
type StoreProduct = { id: string; name: string; description: string; kind: StoreKind; value: string; price: number };

const PRODUCTS: StoreProduct[] = [
  { id: 'frame_aurora', name: 'Aurora ramkasi', description: 'Profil uchun yorqin aurora ramkasi', kind: 'frame', value: 'aurora', price: 150 },
  { id: 'frame_royal', name: 'Royal ramkasi', description: 'Oltin tusli qirollik ramkasi', kind: 'frame', value: 'royal', price: 250 },
  { id: 'frame_ocean', name: 'Ocean ramkasi', description: 'Moviy okean uslubidagi ramka', kind: 'frame', value: 'ocean', price: 200 },
  { id: 'effect_neon3d', name: 'Neon 3D', description: 'Binafsha neon yaltirashli 3D profil effekti', kind: 'frame', value: 'neon3d', price: 450 },
  { id: 'effect_inferno3d', name: 'Inferno 3D', description: 'Olovrang hajmli 3D effekt', kind: 'frame', value: 'inferno3d', price: 500 },
  { id: 'effect_frost3d', name: 'Frost 3D', description: 'Muzdek moviy 3D nur effekti', kind: 'frame', value: 'frost3d', price: 450 },
  { id: 'effect_galaxy3d', name: 'Galaxy 3D', description: 'Kosmik binafsha-ko‘k 3D effekt', kind: 'frame', value: 'galaxy3d', price: 600 },
  { id: 'decoration_crown', name: 'Toj bezagi', description: 'Avatar uchun toj belgisi', kind: 'decoration', value: 'crown', price: 350 },
  { id: 'decoration_laurel', name: 'Laurel bezagi', description: 'Avatar uchun dafna yaprog‘i', kind: 'decoration', value: 'laurel', price: 180 },
  { id: 'decoration_star', name: 'Yulduz bezagi', description: 'Avatar uchun yulduz belgisi', kind: 'decoration', value: 'star', price: 120 },
  { id: 'decoration_book_wings', name: 'Kitob qanotlari', description: 'Profil avataringizni harakatlanuvchi kitob qanotlari, bitiruv qalpog‘i va yaltiraydigan yulduzlar bilan bezaydi', kind: 'decoration', value: 'book_wings', price: 850 },
  { id: 'decoration_laurel_wreath', name: 'Dafna toji', description: 'Profil avataringizni o‘sib ochiladigan yashil dafna shoxlari va mayin zumrad nuri bilan bezaydi', kind: 'decoration', value: 'laurel_wreath', price: 650 },
  { id: 'badge_legend', name: 'Legend nishoni', description: 'Profilingizda afsonaviy bilimdon nishoni', kind: 'badge', value: 'legend', price: 700 },
  { id: 'badge_champion', name: 'Champion nishoni', description: 'G‘oliblar uchun oltin chempion belgisi', kind: 'badge', value: 'champion', price: 550 },
  { id: 'badge_scholar', name: 'Scholar nishoni', description: 'Bilim va izlanish ramzi', kind: 'badge', value: 'scholar', price: 350 },
  { id: 'badge_streak', name: 'Streak nishoni', description: 'Doimiy faollik uchun olov belgisi', kind: 'badge', value: 'streak', price: 300 },
  { id: 'badge_mythic', name: 'Mythic kristall nishoni', description: 'Binafsha ametist, hajmli kristall va sirli nur animatsiyasi', kind: 'badge', value: 'mythic', price: 950 },
  { id: 'badge_phoenix', name: 'Phoenix nishoni', description: 'Olovli feniks kuchi va jonli alangali metall medal', kind: 'badge', value: 'phoenix', price: 1100 },
  { id: 'badge_cyber', name: 'Cyber core nishoni', description: 'Neon moviy texno medal va aylanuvchi energiya halqasi', kind: 'badge', value: 'cyber', price: 1050 },
  { id: 'badge_celestial', name: 'Celestial nishoni', description: 'Yulduzli kosmik medal, mayin pushti nur va yaltirash', kind: 'badge', value: 'celestial', price: 1250 },
];

@Injectable()
export class ZcStoreService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async catalog(userId: string) {
    const owned = await this.dataSource.getRepository(ZcStoreItem).find({ where: { userId } });
    const ownedIds = new Set(owned.map((item) => item.itemId));
    return {
      currency: 'ZC',
      items: PRODUCTS.map((product) => ({ ...product, owned: ownedIds.has(product.id) })),
    };
  }

  async inventory(userId: string) {
    return this.dataSource.getRepository(ZcStoreItem).find({
      where: { userId },
      order: { purchasedAt: 'DESC' },
    });
  }

  async deleteInventoryItem(userId: string, itemId: string) {
    const itemRepo = this.dataSource.getRepository(ZcStoreItem);
    const ownedItem = await itemRepo.findOne({ where: { userId, itemId } });
    if (!ownedItem) throw new NotFoundException('Sotib olingan mahsulot topilmadi');

    await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

      const product = PRODUCTS.find((entry) => entry.id === ownedItem.itemId);
      if (product?.kind === 'frame' && user.profileFrame === product.value) user.profileFrame = null;
      if (product?.kind === 'decoration' && user.avatarDecoration === product.value) user.avatarDecoration = null;
      if (product?.kind === 'badge' && user.profileBadge === product.value) user.profileBadge = null;

      await manager.save(User, user);
      await manager.remove(ZcStoreItem, ownedItem);
    });

    return { deleted: true, itemId };
  }

  async purchase(userId: string, itemId: string) {
    const product = PRODUCTS.find((item) => item.id === itemId);
    if (!product) throw new NotFoundException('Do‘kon mahsuloti topilmadi');

    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

      const itemRepo = manager.getRepository(ZcStoreItem);
      const alreadyOwned = await itemRepo.findOne({ where: { userId, itemId } });
      if (alreadyOwned) {
        return { purchased: false, alreadyOwned: true, item: product, balance: user.zcBalance };
      }

      const balance = Number(user.zcBalance ?? 0);
      if (!Number.isSafeInteger(balance) || balance < product.price) {
        throw new BadRequestException('ZC balansi xarid uchun yetarli emas');
      }

      user.zcBalance = balance - product.price;

      // Every successful Shop purchase clears the currently equipped 3D effect
      // and profile badge. Purchased cosmetics remain in inventory and can be
      // equipped later from the collection screen.
      if (user.profileFrame?.endsWith('3d')) user.profileFrame = null;
      user.profileBadge = null;

      // Standard frames and avatar decorations may still be equipped on purchase.
      // 3D effects and badges are deliberately not auto-equipped.
      if (product.kind === 'frame' && !product.value.endsWith('3d')) user.profileFrame = product.value;
      else if (product.kind === 'decoration') user.avatarDecoration = product.value;

      await manager.save(User, user);
      await manager.save(ZcTransaction, manager.create(ZcTransaction, {
        userId,
        type: 'debit',
        amount: product.price,
        balanceAfter: user.zcBalance,
        reason: `Do‘kon: ${product.name}`,
        idempotencyKey: `store:${userId}:${itemId}`,
      }));
      await itemRepo.save(itemRepo.create({
        userId,
        itemId: product.id,
        kind: product.kind,
        price: product.price,
      }));

      return {
        purchased: true,
        alreadyOwned: false,
        item: product,
        balance: user.zcBalance,
        equipped: true,
      };
    });
  }
}