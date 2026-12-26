type IapMock = typeof import('../../../__mocks__/expo-iap');

// purchases.ts keeps its store connection in module state, so every test loads
// fresh copies of it, the pro store, the expo-iap mock and AsyncStorage.
function load() {
  jest.resetModules();
  const storage = require('@react-native-async-storage/async-storage').default as { setItem: (k: string, v: string) => Promise<void> };
  const iap = require('expo-iap') as IapMock;
  const purchases = require('../purchases') as typeof import('../purchases');
  const { useProStore, selectIsPro } = require('../../store/pro-store') as typeof import('../../store/pro-store');
  return { storage, iap, purchases, useProStore, isPro: () => selectIsPro(useProStore.getState()) };
}

const PRO = 'app.coursebell.pro';

function purchase(overrides: Record<string, unknown> = {}) {
  return { id: 't1', productId: PRO, purchaseState: 'purchased', ...overrides };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('initPurchases', () => {
  it('connects once and registers one update listener', async () => {
    const { iap, purchases } = load();

    await Promise.all([purchases.initPurchases(), purchases.initPurchases()]);
    await purchases.initPurchases();

    expect(iap.initConnection).toHaveBeenCalledTimes(1);
    expect(iap.purchaseUpdatedListener).toHaveBeenCalledTimes(1);
  });

  it('reports an unreachable store and tries again next time', async () => {
    const { iap, purchases } = load();
    iap.initConnection.mockRejectedValueOnce(new Error('offline'));

    expect(await purchases.initPurchases()).toBe(false);
    expect(await purchases.initPurchases()).toBe(true);
    expect(iap.initConnection).toHaveBeenCalledTimes(2);
  });
});

describe('purchase updates', () => {
  it('unlocks Pro and finishes the transaction, harmlessly when delivered twice', async () => {
    const { iap, purchases, isPro } = load();
    await purchases.initPurchases();

    iap.__emitPurchaseUpdate(purchase());
    iap.__emitPurchaseUpdate(purchase());
    await flush();

    expect(isPro()).toBe(true);
    expect(iap.finishTransaction).toHaveBeenCalledWith({ purchase: purchase(), isConsumable: false });
  });

  it('unlocks Pro when an Ask to Buy request is approved later', async () => {
    const { iap, purchases, useProStore, isPro } = load();
    iap.requestPurchase.mockRejectedValueOnce({ code: 'deferred-payment' });
    expect(await purchases.buyPro()).toBe('pending');
    expect(useProStore.getState().pending).toBe(true);

    iap.__emitPurchaseUpdate(purchase());
    await flush();

    expect(isPro()).toBe(true);
    expect(useProStore.getState().pending).toBe(false);
  });

  it('ignores other products and pending transactions', async () => {
    const { iap, purchases, isPro } = load();
    await purchases.initPurchases();

    iap.__emitPurchaseUpdate(purchase({ productId: 'something.else' }));
    iap.__emitPurchaseUpdate(purchase({ purchaseState: 'pending' }));
    await flush();

    expect(isPro()).toBe(false);
    expect(iap.finishTransaction).not.toHaveBeenCalled();
  });

  it('listens before connecting, so transactions replayed during the connection are caught', async () => {
    const { iap, purchases, isPro } = load();
    iap.initConnection.mockImplementationOnce(async () => {
      iap.__emitPurchaseUpdate(purchase());
      return true;
    });

    await purchases.initPurchases();
    await flush();

    expect(isPro()).toBe(true);
    expect(iap.finishTransaction).toHaveBeenCalledTimes(1);
  });

  it('still finishes the transaction when caching the status fails', async () => {
    const { storage, iap, purchases, isPro } = load();
    jest.spyOn(storage, 'setItem').mockRejectedValue(new Error('disk full'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await purchases.initPurchases();

    iap.__emitPurchaseUpdate(purchase());
    await flush();

    expect(isPro()).toBe(true);
    expect(iap.finishTransaction).toHaveBeenCalledTimes(1);
  });
});

describe('refreshEntitlement', () => {
  it('reports yes for an active Pro purchase', async () => {
    const { iap, purchases, isPro } = load();
    iap.getAvailablePurchases.mockResolvedValueOnce([purchase()]);

    expect(await purchases.refreshEntitlement()).toBe('yes');
    expect(iap.getAvailablePurchases).toHaveBeenCalledWith({ onlyIncludeActiveItemsIOS: true });
    expect(isPro()).toBe(true);
  });

  it('reports no for a revoked purchase (refund or Family Sharing removed)', async () => {
    const { iap, purchases, useProStore, isPro } = load();
    await useProStore.getState().setStatus('yes');
    iap.getAvailablePurchases.mockResolvedValueOnce([purchase({ revocationDateIOS: 1_800_000_000_000 })]);

    expect(await purchases.refreshEntitlement()).toBe('no');
    expect(isPro()).toBe(false);
  });

  it('leaves the last known answer alone when the store is unreachable', async () => {
    const { storage, iap, purchases, useProStore, isPro } = load();
    await storage.setItem('@classhop/pro', 'yes');
    await useProStore.getState().loadPro();
    iap.getAvailablePurchases.mockRejectedValueOnce(new Error('offline'));

    expect(await purchases.refreshEntitlement()).toBe('unreachable');
    expect(useProStore.getState().status).toBe('unknown');
    expect(isPro()).toBe(true);
  });
});

describe('stale entitlement answers', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  }

  it('do not relock Pro after a purchase made while a refresh was in flight', async () => {
    const { iap, purchases, isPro } = load();
    const held = deferred<unknown[]>();
    iap.getAvailablePurchases.mockReturnValueOnce(held.promise);
    iap.requestPurchase.mockResolvedValueOnce(purchase());

    const refresh = purchases.refreshEntitlement();
    expect(await purchases.buyPro()).toBe('purchased');
    held.resolve([]);

    expect(await refresh).toBe('yes');
    expect(isPro()).toBe(true);
  });

  it('do not overwrite the answer to a newer refresh', async () => {
    const { iap, purchases, useProStore } = load();
    const older = deferred<unknown[]>();
    iap.getAvailablePurchases.mockReturnValueOnce(older.promise).mockResolvedValueOnce([]);

    const first = purchases.refreshEntitlement();
    expect(await purchases.refreshEntitlement()).toBe('no');
    older.resolve([purchase()]);
    await first;

    expect(useProStore.getState().status).toBe('no');
  });
});

describe('fetchProPrice', () => {
  it('returns the localized price', async () => {
    const { iap, purchases } = load();
    iap.fetchProducts.mockResolvedValueOnce([{ id: PRO, displayPrice: '4,99 €' }]);

    expect(await purchases.fetchProPrice()).toBe('4,99 €');
    expect(iap.fetchProducts).toHaveBeenCalledWith({ skus: [PRO], type: 'in-app' });
  });

  it('returns null when the product is missing or the store fails', async () => {
    const { iap, purchases } = load();
    expect(await purchases.fetchProPrice()).toBeNull();

    iap.fetchProducts.mockRejectedValueOnce(new Error('offline'));
    expect(await purchases.fetchProPrice()).toBeNull();
  });
});

describe('buyPro', () => {
  it('reports purchased and unlocks Pro', async () => {
    const { iap, purchases, isPro } = load();
    iap.requestPurchase.mockResolvedValueOnce(purchase());

    expect(await purchases.buyPro()).toBe('purchased');
    expect(iap.requestPurchase).toHaveBeenCalledWith({ request: { apple: { sku: PRO } }, type: 'in-app' });
    expect(isPro()).toBe(true);
  });

  it('clears an earlier Ask to Buy wait while the user tries again', async () => {
    const { iap, purchases, useProStore } = load();
    useProStore.getState().setPending(true);
    let pendingDuringSheet: boolean | undefined;
    iap.requestPurchase.mockImplementationOnce(async () => {
      pendingDuringSheet = useProStore.getState().pending;
      return purchase();
    });

    expect(await purchases.buyPro()).toBe('purchased');
    expect(pendingDuringSheet).toBe(false);
    expect(useProStore.getState().pending).toBe(false);
  });

  it.each([
    ['cancelled', { code: 'user-cancelled' }],
    ['failed', { code: 'network-error' }],
  ])('keeps an earlier Ask to Buy wait when a retry is %s', async (result, error) => {
    const { iap, purchases, useProStore } = load();
    useProStore.getState().setPending(true);
    iap.requestPurchase.mockRejectedValueOnce(error);

    expect(await purchases.buyPro()).toBe(result);
    expect(useProStore.getState().pending).toBe(true);
  });

  it('reports purchased even when caching the status fails', async () => {
    const { storage, iap, purchases, isPro } = load();
    jest.spyOn(storage, 'setItem').mockRejectedValue(new Error('disk full'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    iap.requestPurchase.mockResolvedValueOnce(purchase());

    expect(await purchases.buyPro()).toBe('purchased');
    expect(isPro()).toBe(true);
  });

  it('does not bring back the wait when the request is approved while a retry is cancelled', async () => {
    const { iap, purchases, useProStore } = load();
    useProStore.getState().setPending(true);
    iap.requestPurchase.mockImplementationOnce(async () => {
      iap.__emitPurchaseUpdate(purchase());
      await new Promise((resolve) => setTimeout(resolve, 0));
      throw { code: 'user-cancelled' };
    });

    expect(await purchases.buyPro()).toBe('cancelled');
    expect(useProStore.getState()).toMatchObject({ status: 'yes', pending: false });
    await useProStore.getState().setStatus('no');
    expect(useProStore.getState().pending).toBe(false);
  });

  it('reports a cancelled sheet without unlocking', async () => {
    const { iap, purchases, isPro } = load();
    iap.requestPurchase.mockRejectedValueOnce({ code: 'user-cancelled' });

    expect(await purchases.buyPro()).toBe('cancelled');
    expect(isPro()).toBe(false);
  });

  it('reports any other error as failed', async () => {
    const { iap, purchases } = load();
    iap.requestPurchase.mockRejectedValueOnce({ code: 'network-error' });

    expect(await purchases.buyPro()).toBe('failed');
  });

  it('reports failed when the store cannot be reached', async () => {
    const { iap, purchases } = load();
    iap.initConnection.mockRejectedValueOnce(new Error('offline'));

    expect(await purchases.buyPro()).toBe('failed');
    expect(iap.requestPurchase).not.toHaveBeenCalled();
  });
});

describe('restorePro', () => {
  it('reports restored when the store finds Pro', async () => {
    const { iap, purchases, isPro } = load();
    iap.getAvailablePurchases.mockResolvedValueOnce([purchase()]);

    expect(await purchases.restorePro()).toBe('restored');
    expect(iap.restorePurchases).toHaveBeenCalled();
    expect(isPro()).toBe(true);
  });

  it('reports none when the Apple ID never bought Pro', async () => {
    const { purchases } = load();

    expect(await purchases.restorePro()).toBe('none');
  });

  it('reports unreachable when the sync fails', async () => {
    const { iap, purchases } = load();
    iap.restorePurchases.mockRejectedValueOnce(new Error('offline'));

    expect(await purchases.restorePro()).toBe('unreachable');
  });

  it('reports cancelled when the Apple Account sign-in is cancelled', async () => {
    const { iap, purchases } = load();
    iap.restorePurchases.mockRejectedValueOnce({ code: 'user-cancelled' });

    expect(await purchases.restorePro()).toBe('cancelled');
    expect(iap.getAvailablePurchases).not.toHaveBeenCalled();
  });
});
