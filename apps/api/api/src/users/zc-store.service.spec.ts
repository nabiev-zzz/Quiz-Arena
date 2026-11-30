import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { ZcStoreService } from './zc-store.service';

describe('ZcStoreService', () => {
  const user = {
    id: 'user-1',
    zcBalance: 1000,
    profileFrame: null as string | null,
    avatarDecoration: null as string | null,
    profileBadge: null as string | null,
  };

  let service: ZcStoreService;
  let manager: any;
  let itemRepository: any;

  beforeEach(() => {
    Object.assign(user, {
      zcBalance: 1000,
      profileFrame: 'galaxy3d',
      avatarDecoration: null,
      profileBadge: 'mythic',
    });
    itemRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      find: jest.fn().mockResolvedValue([]),
      remove: jest.fn(async (value) => value),
    };
    manager = {
      findOne: jest.fn().mockResolvedValue(user),
      getRepository: jest.fn((entity) => entity.name === 'ZcStoreItem'
        ? itemRepository
        : { create: jest.fn((value) => value) }),
      save: jest.fn(async (_entity, value) => value),
      remove: jest.fn(async (_entity, value) => value),
      create: jest.fn((_entity, value) => value),
    };
    const dataSource = {
      getRepository: jest.fn(() => itemRepository),
      transaction: jest.fn((callback) => callback(manager)),
    };
    service = new ZcStoreService(dataSource as any);
  });

  it('purchases a badge without equipping it and clears the existing effect and badge', async () => {
    const result = await service.purchase('user-1', 'badge_legend');

    expect(result.purchased).toBe(true);
    expect(user.zcBalance).toBe(300);
    expect(user.profileFrame).toBeNull();
    expect(user.profileBadge).toBeNull();
    expect(itemRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'user-1',
      itemId: 'badge_legend',
      kind: 'badge',
      price: 700,
    }));
  });

  it('purchases and equips the new premium mythic badge', async () => {
    const result = await service.purchase('user-1', 'badge_mythic');

    expect(result.purchased).toBe(true);
    expect(result.item).toEqual(expect.objectContaining({ id: 'badge_mythic', kind: 'badge', value: 'mythic', price: 950 }));
    expect(user.zcBalance).toBe(50);
    expect(user.profileFrame).toBeNull();
    expect(user.profileBadge).toBeNull();
    expect(itemRepository.save).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1', itemId: 'badge_mythic', kind: 'badge', price: 950 }));
  });

  it('purchases and equips the animated book wings avatar', async () => {
    const result = await service.purchase('user-1', 'decoration_book_wings');

    expect(result.purchased).toBe(true);
    expect(result.item).toEqual(expect.objectContaining({
      id: 'decoration_book_wings',
      kind: 'decoration',
      value: 'book_wings',
      price: 850,
    }));
    expect(user.zcBalance).toBe(150);
    expect(user.avatarDecoration).toBe('book_wings');
    expect(user.profileFrame).toBeNull();
    expect(user.profileBadge).toBeNull();
    expect(itemRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'user-1',
      itemId: 'decoration_book_wings',
      kind: 'decoration',
      price: 850,
    }));
  });

  it('purchases and equips the animated laurel wreath avatar', async () => {
    const result = await service.purchase('user-1', 'decoration_laurel_wreath');

    expect(result.purchased).toBe(true);
    expect(result.item).toEqual(expect.objectContaining({
      id: 'decoration_laurel_wreath',
      kind: 'decoration',
      value: 'laurel_wreath',
      price: 650,
    }));
    expect(user.zcBalance).toBe(350);
    expect(user.avatarDecoration).toBe('laurel_wreath');
    expect(user.profileFrame).toBeNull();
    expect(user.profileBadge).toBeNull();
    expect(itemRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'user-1',
      itemId: 'decoration_laurel_wreath',
      kind: 'decoration',
      price: 650,
    }));
  });

  it('does not auto-equip a purchased 3D effect and clears the profile badge', async () => {
    const result = await service.purchase('user-1', 'effect_neon3d');

    expect(result.purchased).toBe(true);
    expect(user.profileFrame).toBeNull();
    expect(user.profileBadge).toBeNull();
    expect(user.zcBalance).toBe(550);
    expect(itemRepository.save).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'user-1',
      itemId: 'effect_neon3d',
      kind: 'frame',
      price: 450,
    }));
  });

  it('equips a standard frame but clears the existing effect and profile badge', async () => {
    const result = await service.purchase('user-1', 'frame_aurora');

    expect(result.purchased).toBe(true);
    expect(user.profileFrame).toBe('aurora');
    expect(user.profileBadge).toBeNull();
  });


  it('deletes only the signed-in user inventory item and clears it if equipped', async () => {
    const ownedItem = { userId: 'user-1', itemId: 'badge_mythic', kind: 'badge', price: 950 };
    itemRepository.findOne.mockResolvedValue(ownedItem);

    const result = await service.deleteInventoryItem('user-1', 'badge_mythic');

    expect(result).toEqual({ deleted: true, itemId: 'badge_mythic' });
    expect(user.profileBadge).toBeNull();
    expect(manager.remove).toHaveBeenCalledWith(expect.anything(), ownedItem);
  });

  it('does not delete another user item or an item not in inventory', async () => {
    itemRepository.findOne.mockResolvedValue(null);

    await expect(service.deleteInventoryItem('user-1', 'badge_mythic'))
      .rejects.toThrow('Sotib olingan mahsulot topilmadi');
    expect(manager.remove).not.toHaveBeenCalled();
  });

  it('does not charge twice for an already owned cosmetic', async () => {
    itemRepository.findOne.mockResolvedValue({ itemId: 'badge_legend' });

    const result = await service.purchase('user-1', 'badge_legend');

    expect(result.alreadyOwned).toBe(true);
    expect(user.zcBalance).toBe(1000);
    expect(itemRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a purchase when the account has insufficient ZC', async () => {
    user.zcBalance = 100;

    await expect(service.purchase('user-1', 'badge_legend'))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(itemRepository.save).not.toHaveBeenCalled();
  });
});
