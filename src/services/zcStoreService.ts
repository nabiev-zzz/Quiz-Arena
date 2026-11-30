import { API_BASE_URL, apiFetch, getToken } from './authService';

export interface ZcStoreProduct {
  id: string;
  name: string;
  description: string;
  kind: 'frame' | 'decoration' | 'badge';
  value: string;
  price: number;
  owned: boolean;
}

export interface ZcStoreInventoryItem {
  id: string;
  itemId: string;
  kind: 'frame' | 'decoration' | 'badge';
  price: number;
  purchasedAt: string;
}

export interface ZcStoreCatalog {
  currency: 'ZC';
  items: ZcStoreProduct[];
}

async function storeRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = await getToken();
  if (!token) throw new Error('Avval hisobingizga kiring');
  const response = await apiFetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : 'ZC do‘koni bilan aloqa xatosi');
  }
  return data as T;
}

export function getZcStoreCatalog(): Promise<ZcStoreCatalog> {
  return storeRequest<ZcStoreCatalog>('/api/store/zc/catalog');
}

export function purchaseZcStoreItem(itemId: string): Promise<{
  purchased: boolean;
  alreadyOwned: boolean;
  balance: number;
  equipped?: boolean;
  item: ZcStoreProduct;
}> {
  return storeRequest('/api/store/zc/purchase', 'POST', { itemId });
}

export function deleteZcStoreInventoryItem(itemId: string): Promise<{ deleted: boolean; itemId: string }> {
  return storeRequest(`/api/store/zc/inventory/${encodeURIComponent(itemId)}`, 'DELETE');
}

export function getZcStoreInventory(): Promise<ZcStoreInventoryItem[]> {
  return storeRequest('/api/store/zc/inventory');
}
