import AsyncStorage from '@react-native-async-storage/async-storage';
import { selectIsPro, useProStore } from '../pro-store';

const initial = useProStore.getState();

beforeEach(async () => {
  await AsyncStorage.clear();
  useProStore.setState(initial, true);
});

describe('selectIsPro', () => {
  it('follows the store answer when there is one', () => {
    expect(selectIsPro({ status: 'yes', lastKnown: false })).toBe(true);
    expect(selectIsPro({ status: 'no', lastKnown: true })).toBe(false);
  });

  it('treats unknown as the last known answer (AC 14)', () => {
    expect(selectIsPro({ status: 'unknown', lastKnown: true })).toBe(true);
    expect(selectIsPro({ status: 'unknown', lastKnown: false })).toBe(false);
  });

  it('treats unknown with no last known answer as locked (AC 14)', () => {
    expect(selectIsPro({ status: 'unknown', lastKnown: null })).toBe(false);
  });
});

describe('useProStore', () => {
  it('starts unknown, with no last known answer, until loaded', async () => {
    expect(useProStore.getState()).toMatchObject({ status: 'unknown', lastKnown: null, isLoaded: false });

    await useProStore.getState().loadPro();

    expect(useProStore.getState()).toMatchObject({ status: 'unknown', lastKnown: null, isLoaded: true });
    expect(selectIsPro(useProStore.getState())).toBe(false);
  });

  it('keeps Pro unlocked offline from the cached answer', async () => {
    await useProStore.getState().setStatus('yes');
    useProStore.setState(initial, true);

    await useProStore.getState().loadPro();

    expect(useProStore.getState()).toMatchObject({ status: 'unknown', lastKnown: true });
    expect(selectIsPro(useProStore.getState())).toBe(true);
  });

  it('persists a "no" so a refund stays locked after relaunch', async () => {
    await useProStore.getState().setStatus('yes');
    await useProStore.getState().setStatus('no');
    useProStore.setState(initial, true);

    await useProStore.getState().loadPro();

    expect(useProStore.getState().lastKnown).toBe(false);
    expect(selectIsPro(useProStore.getState())).toBe(false);
  });

  it('clears a pending approval once Pro is unlocked', async () => {
    useProStore.getState().setPending(true);

    await useProStore.getState().setStatus('yes');

    expect(useProStore.getState().pending).toBe(false);
  });

  it('does not wait for approval once Pro is unlocked', async () => {
    await useProStore.getState().setStatus('yes');

    useProStore.getState().setPending(true);

    expect(useProStore.getState().pending).toBe(false);
  });
});
