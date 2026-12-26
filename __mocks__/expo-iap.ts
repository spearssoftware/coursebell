type Listener = (purchase: unknown) => void;

const updateListeners = new Set<Listener>();

export const ErrorCode = {
  UserCancelled: 'user-cancelled',
  DeferredPayment: 'deferred-payment',
  NetworkError: 'network-error',
  PurchaseError: 'purchase-error',
  ServiceError: 'service-error',
} as const;

export const initConnection = jest.fn(() => Promise.resolve(true));
export const endConnection = jest.fn(() => Promise.resolve(true));
export const purchaseUpdatedListener = jest.fn((listener: Listener) => {
  updateListeners.add(listener);
  return { remove: () => updateListeners.delete(listener) };
});
export const purchaseErrorListener = jest.fn(() => ({ remove: jest.fn() }));
export const finishTransaction = jest.fn(() => Promise.resolve(true));
export const getAvailablePurchases = jest.fn(() => Promise.resolve([] as unknown[]));
export const fetchProducts = jest.fn(() => Promise.resolve([] as unknown[]));
export const requestPurchase = jest.fn(() => Promise.resolve(null as unknown));
export const restorePurchases = jest.fn(() => Promise.resolve());

/** Test helper: delivers a transaction to every registered update listener. */
export function __emitPurchaseUpdate(purchase: unknown) {
  updateListeners.forEach((listener) => listener(purchase));
}

/** Test helper: forgets registered listeners. */
export function __resetListeners() {
  updateListeners.clear();
}
