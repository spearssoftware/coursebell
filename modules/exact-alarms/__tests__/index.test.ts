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

  it("falls back to the main settings screen when the app's own won't open", async () => {
    const { openExactAlarmSettings } = load({
      openExactAlarmSettings: () => Promise.reject(new Error('no activity')),
    });
    const { Linking } = require('react-native');
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue(undefined);

    await openExactAlarmSettings();

    expect(sendIntent).toHaveBeenCalledWith('android.settings.SETTINGS');
  });

  it('reports what Android says', () => {
    expect(load({ canScheduleExactAlarms: () => false }).canScheduleExactAlarms()).toBe(false);
    expect(load({ canScheduleExactAlarms: () => true }).canScheduleExactAlarms()).toBe(true);
  });
});
