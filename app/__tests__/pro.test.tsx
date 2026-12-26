import { Alert, AppState, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useProStore } from '../../src/store/pro-store';
import { buyPro, fetchProPrice, restorePro } from '../../src/lib/purchases';

jest.mock('../../src/lib/purchases', () => ({
  buyPro: jest.fn(),
  fetchProPrice: jest.fn(),
  restorePro: jest.fn(),
}));

import ProScreen from '../pro';

const mockBuy = buyPro as jest.Mock;
const mockPrice = fetchProPrice as jest.Mock;
const mockRestore = restorePro as jest.Mock;
const initialPro = useProStore.getState();

// The first render on a cold Jest cache can take longer than the 5 s default.
jest.setTimeout(15000);

beforeEach(() => {
  jest.clearAllMocks();
  mockPrice.mockResolvedValue('$4.99');
  useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function renderLoaded() {
  render(<ProScreen />);
  await screen.findByText('Unlock Pro — $4.99');
}

describe('ProScreen', () => {
  it('sends Android users home without asking the store, since Pro is not offered there', () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    render(<ProScreen />);

    expect(screen.queryByText(/Unlock Pro/)).toBeNull();
    expect(screen.UNSAFE_getByType('Redirect' as unknown as React.ComponentType).props.href).toBe('/');
    expect(mockPrice).not.toHaveBeenCalled();
  });

  it('lists the four features and the localized price', async () => {
    await renderLoaded();

    expect(screen.getByText('Day types')).toBeTruthy();
    expect(screen.getByText('Calendar and holidays')).toBeTruthy();
    expect(screen.getByText('Per-period options')).toBeTruthy();
    expect(screen.getByText('18 more sounds')).toBeTruthy();
    expect(screen.getByText('Restore Purchase')).toBeTruthy();
  });

  it('thanks the buyer and shows Unlocked after a purchase', async () => {
    mockBuy.mockImplementation(async () => {
      await useProStore.getState().setStatus('yes');
      return 'purchased';
    });
    await renderLoaded();

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));

    expect(await screen.findByText('Pro unlocked. Thank you!')).toBeTruthy();
    expect(screen.getByText('Unlocked')).toBeTruthy();
  });

  it('changes nothing and shows no alert when the sheet is cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    mockBuy.mockResolvedValue('cancelled');
    await renderLoaded();

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));

    expect(await screen.findByText('Unlock Pro — $4.99')).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();
  });

  it('alerts when the purchase fails', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    mockBuy.mockResolvedValue('failed');
    await renderLoaded();

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Purchase Failed',
        'The purchase could not be completed. You have not been charged.',
      ),
    );
  });

  it('waits for approval, then unlocks when the store reports it', async () => {
    mockBuy.mockImplementation(async () => {
      useProStore.getState().setPending(true);
      return 'pending';
    });
    await renderLoaded();

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));
    expect(await screen.findByText('Waiting for approval.')).toBeTruthy();

    await act(() => useProStore.getState().setStatus('yes'));

    expect(screen.getByText('Pro unlocked. Thank you!')).toBeTruthy();
    expect(screen.queryByText('Waiting for approval.')).toBeNull();
  });

  it('lets the user try again while waiting, since a declined request never reports back', async () => {
    mockBuy.mockImplementation(async () => {
      useProStore.getState().setPending(true);
      return 'pending';
    });
    await renderLoaded();
    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));
    await screen.findByText('Waiting for approval.');

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));

    await waitFor(() => expect(mockBuy).toHaveBeenCalledTimes(2));
  });

  it('thanks the buyer when an approval arrives while a retry is cancelled', async () => {
    useProStore.setState({ pending: true });
    // buyPro clears the wait before opening the sheet, as the real one does.
    mockBuy.mockImplementation(async () => {
      useProStore.getState().setPending(false);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await useProStore.getState().setStatus('yes');
      return 'cancelled';
    });
    await renderLoaded();

    fireEvent.press(screen.getByText('Unlock Pro — $4.99'));

    expect(await screen.findByText('Pro unlocked. Thank you!')).toBeTruthy();
  });

  it('disables the button when the store is unavailable', async () => {
    mockPrice.mockResolvedValue(null);
    render(<ProScreen />);

    fireEvent.press(await screen.findByText('Store unavailable'));

    expect(mockBuy).not.toHaveBeenCalled();
  });

  it('fetches the price again when the app returns to the foreground', async () => {
    const listeners: Array<(state: string) => void> = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    mockPrice.mockResolvedValueOnce(null);
    render(<ProScreen />);
    await screen.findByText('Store unavailable');

    act(() => listeners.forEach((listener) => listener('active')));

    expect(await screen.findByText('Unlock Pro — $4.99')).toBeTruthy();
  });

  it('keeps the screen as it was when a restore sign-in is cancelled', async () => {
    mockRestore.mockResolvedValueOnce('none').mockResolvedValueOnce('cancelled');
    await renderLoaded();
    fireEvent.press(screen.getByText('Restore Purchase'));
    await screen.findByText('No previous purchase found for this Apple ID.');

    fireEvent.press(screen.getByText('Restore Purchase'));

    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(2));
    expect(screen.getByText('No previous purchase found for this Apple ID.')).toBeTruthy();
    expect(screen.queryByText('Could not reach the App Store. Try again later.')).toBeNull();
  });

  it.each([
    ['restored', 'Pro restored.'],
    ['none', 'No previous purchase found for this Apple ID.'],
    ['unreachable', 'Could not reach the App Store. Try again later.'],
  ])('shows the restore result for %s', async (result, text) => {
    mockRestore.mockResolvedValue(result);
    await renderLoaded();

    fireEvent.press(screen.getByText('Restore Purchase'));

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('reads Unlocked for a Pro user and still offers Restore Purchase', async () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    render(<ProScreen />);

    expect(await screen.findByText('Unlocked')).toBeTruthy();
    expect(screen.queryByText('Unlock Pro — $4.99')).toBeNull();
    expect(screen.getByText('Restore Purchase')).toBeTruthy();
  });
});
