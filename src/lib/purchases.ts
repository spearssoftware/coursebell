import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
} from 'expo-iap';
import type { Purchase } from 'expo-iap';
import { useProStore } from '../store/pro-store';

// The only module that talks to the App Store. Everything else asks the pro
// store's selectIsPro.

export const PRO_PRODUCT_ID = 'app.coursebell.pro';

export type EntitlementResult = 'yes' | 'no' | 'unreachable';
export type BuyResult = 'purchased' | 'cancelled' | 'pending' | 'failed';
export type RestoreResult = 'restored' | 'none' | 'unreachable';

let connection: Promise<boolean> | null = null;

function isRevoked(purchase: Purchase): boolean {
  return 'revocationDateIOS' in purchase && purchase.revocationDateIOS != null;
}

function isActivePro(purchase: Purchase): boolean {
  return purchase.productId === PRO_PRODUCT_ID
    && purchase.purchaseState === 'purchased'
    && !isRevoked(purchase);
}

// Runs for every transaction StoreKit reports: a purchase made now, one
// replayed at launch, and an Ask to Buy request approved later. Setting the
// status and finishing an already finished transaction are both harmless, so
// a second delivery of the same purchase changes nothing.
async function handlePurchaseUpdate(purchase: Purchase): Promise<void> {
  if (purchase.productId !== PRO_PRODUCT_ID) return;
  if (isRevoked(purchase)) {
    await refreshEntitlement();
    return;
  }
  if (purchase.purchaseState !== 'purchased') return;
  await useProStore.getState().setStatus('yes');
  await finishTransaction({ purchase, isConsumable: false }).catch((e) =>
    console.warn('Failed to finish the Pro transaction; StoreKit will replay it', e),
  );
}

/** Connects to the store once and starts listening for transactions. False if the store is unreachable. */
export function initPurchases(): Promise<boolean> {
  connection ??= initConnection()
    .then((connected) => {
      if (!connected) throw new Error('The App Store connection was refused');
      purchaseUpdatedListener((purchase) => {
        handlePurchaseUpdate(purchase);
      });
      return true;
    })
    .catch(() => {
      connection = null;
      return false;
    });
  return connection;
}

/** Asks the store whether Pro is owned and records the answer. Unreachable leaves the status as it was. */
export async function refreshEntitlement(): Promise<EntitlementResult> {
  try {
    if (!(await initPurchases())) return 'unreachable';
    const purchases = await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
    const result = purchases.some(isActivePro) ? 'yes' : 'no';
    await useProStore.getState().setStatus(result);
    return result;
  } catch {
    return 'unreachable';
  }
}

/** The localized price, or null when the store or the product cannot be reached. */
export async function fetchProPrice(): Promise<string | null> {
  try {
    if (!(await initPurchases())) return null;
    const products = await fetchProducts({ skus: [PRO_PRODUCT_ID], type: 'in-app' });
    const product = (products ?? []).find((p) => p.id === PRO_PRODUCT_ID);
    return product?.displayPrice ?? null;
  } catch {
    return null;
  }
}

// On iOS, requestPurchase resolves with the purchase and also emits it to the
// update listener; cancellation and Ask to Buy arrive as rejections with
// 'user-cancelled' and 'deferred-payment'.
export async function buyPro(): Promise<BuyResult> {
  if (!(await initPurchases())) return 'failed';
  const store = useProStore.getState();
  try {
    const result = await requestPurchase({
      request: { apple: { sku: PRO_PRODUCT_ID } },
      type: 'in-app',
    });
    const purchases = result == null ? [] : Array.isArray(result) ? result : [result];
    const pro = purchases.find((p) => p.productId === PRO_PRODUCT_ID);
    if (pro && isActivePro(pro)) {
      await store.setStatus('yes');
      return 'purchased';
    }
    if (pro?.purchaseState === 'pending') {
      store.setPending(true);
      return 'pending';
    }
    return useProStore.getState().status === 'yes' ? 'purchased' : 'failed';
  } catch (e) {
    const code = (e as { code?: unknown } | null)?.code;
    if (code === ErrorCode.UserCancelled) return 'cancelled';
    if (code === ErrorCode.DeferredPayment) {
      store.setPending(true);
      return 'pending';
    }
    return 'failed';
  }
}

export async function restorePro(): Promise<RestoreResult> {
  try {
    if (!(await initPurchases())) return 'unreachable';
    await restorePurchases();
  } catch {
    return 'unreachable';
  }
  const result = await refreshEntitlement();
  return result === 'yes' ? 'restored' : result === 'no' ? 'none' : 'unreachable';
}
