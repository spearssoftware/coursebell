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
export type RestoreResult = 'restored' | 'none' | 'cancelled' | 'unreachable';

let connection: Promise<boolean> | null = null;
let listening = false;
// Bumped by every entitlement query and every unlock, so an answer to an
// older query never overwrites a newer one (a refresh started before a
// purchase finished would otherwise relock Pro).
let entitlementSeq = 0;

function isRevoked(purchase: Purchase): boolean {
  return 'revocationDateIOS' in purchase && purchase.revocationDateIOS != null;
}

function isActivePro(purchase: Purchase): boolean {
  return purchase.productId === PRO_PRODUCT_ID
    && purchase.purchaseState === 'purchased'
    && !isRevoked(purchase);
}

async function unlock(): Promise<void> {
  entitlementSeq++;
  await useProStore.getState().setStatus('yes');
}

// Runs for every transaction StoreKit reports: a purchase made now, one
// replayed at launch, and an Ask to Buy request approved later. Unlocking and
// finishing an already finished transaction are both harmless, so a second
// delivery of the same purchase changes nothing. OpenIAP does not deliver
// revocations here; refunds are picked up by refreshEntitlement.
async function handlePurchaseUpdate(purchase: Purchase): Promise<void> {
  if (!isActivePro(purchase)) return;
  await unlock();
  await finishTransaction({ purchase, isConsumable: false }).catch((e) =>
    console.warn('Failed to finish the Pro transaction; StoreKit will replay it', e),
  );
}

/** Connects to the store once and starts listening for transactions. False if the store is unreachable. */
export function initPurchases(): Promise<boolean> {
  // The listener goes first: OpenIAP replays unfinished transactions while
  // initConnection is still running.
  if (!listening) {
    listening = true;
    purchaseUpdatedListener((purchase) => {
      handlePurchaseUpdate(purchase);
    });
  }
  connection ??= initConnection()
    .then((connected) => {
      if (!connected) throw new Error('The App Store connection was refused');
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
  const seq = ++entitlementSeq;
  try {
    if (!(await initPurchases())) return 'unreachable';
    const purchases = await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
    const result = purchases.some(isActivePro) ? 'yes' : 'no';
    if (seq !== entitlementSeq) {
      // Superseded by a newer query or an unlock, which own the status.
      return useProStore.getState().status === 'yes' ? 'yes' : result;
    }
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
function errorCode(e: unknown): unknown {
  return (e as { code?: unknown } | null)?.code;
}

export async function buyPro(): Promise<BuyResult> {
  if (!(await initPurchases())) return 'failed';
  const store = useProStore.getState();
  // A declined or expired Ask to Buy request never reports back, so each new
  // attempt starts clean; StoreKit says again if the request is still waiting.
  // A cancelled or failed attempt puts the earlier state back.
  const wasPending = store.pending;
  store.setPending(false);
  try {
    const result = await requestPurchase({
      request: { apple: { sku: PRO_PRODUCT_ID } },
      type: 'in-app',
    });
    const purchases = result == null ? [] : Array.isArray(result) ? result : [result];
    const pro = purchases.find((p) => p.productId === PRO_PRODUCT_ID);
    if (pro && isActivePro(pro)) {
      await unlock();
      return 'purchased';
    }
    if (pro?.purchaseState === 'pending') {
      store.setPending(true);
      return 'pending';
    }
    if (useProStore.getState().status === 'yes') return 'purchased';
    store.setPending(wasPending);
    return 'failed';
  } catch (e) {
    const code = errorCode(e);
    if (code === ErrorCode.DeferredPayment) {
      store.setPending(true);
      return 'pending';
    }
    store.setPending(wasPending);
    return code === ErrorCode.UserCancelled ? 'cancelled' : 'failed';
  }
}

export async function restorePro(): Promise<RestoreResult> {
  try {
    if (!(await initPurchases())) return 'unreachable';
    await restorePurchases();
  } catch (e) {
    // Cancelling the Apple Account sign-in that a restore can show.
    return errorCode(e) === ErrorCode.UserCancelled ? 'cancelled' : 'unreachable';
  }
  const result = await refreshEntitlement();
  return result === 'yes' ? 'restored' : result === 'no' ? 'none' : 'unreachable';
}
