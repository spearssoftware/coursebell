import { Alert } from 'react-native';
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

beforeEach(() => {
  jest.clearAllMocks();
  mockPrice.mockResolvedValue('$4.99');
  useProStore.setState({ ...initialPro, status: 'no', lastKnown: false, isLoaded: true }, true);
});

async function renderLoaded() {
  render(<ProScreen />);
  await screen.findByText('Unlock Pro — $4.99');
}

describe('ProScreen', () => {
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

  it('disables the button when the store is unavailable', async () => {
    mockPrice.mockResolvedValue(null);
    render(<ProScreen />);

    fireEvent.press(await screen.findByText('Store unavailable'));

    expect(mockBuy).not.toHaveBeenCalled();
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
