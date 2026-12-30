const mockRequireOptionalNativeModule = jest.fn();
jest.mock('expo', () => ({ requireOptionalNativeModule: mockRequireOptionalNativeModule }));

// The module looks up its native half on import, so each case loads a fresh copy.
function load(native: unknown): typeof import('..') {
  mockRequireOptionalNativeModule.mockReturnValue(native);
  let loaded: typeof import('..') | undefined;
  jest.isolateModules(() => {
    loaded = require('..');
  });
  return loaded!;
}

afterEach(() => jest.restoreAllMocks());

describe('exact-alarms', () => {
  it('counts exact alarms as allowed without the native module, as on iOS', async () => {
    const { canScheduleExactAlarms, openExactAlarmSettings } = load(null);

    expect(canScheduleExactAlarms()).toBe(true);
    await expect(openExactAlarmSettings()).resolves.toBeUndefined();
  });

  it('reports what Android says', () => {
    expect(load({ canScheduleExactAlarms: () => false }).canScheduleExactAlarms()).toBe(false);
    expect(load({ canScheduleExactAlarms: () => true }).canScheduleExactAlarms()).toBe(true);
  });
});
