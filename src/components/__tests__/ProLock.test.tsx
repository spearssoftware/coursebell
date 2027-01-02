import { Platform } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { useProStore } from '../../store/pro-store';
import { useProGate } from '../ProLock';

const push = jest.fn();
const initialPro = useProStore.getState();

beforeEach(() => {
  push.mockClear();
  jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
});

afterEach(() => {
  jest.restoreAllMocks();
  useProStore.setState(initialPro, true);
});

describe('useProGate', () => {
  it('runs the action for a Pro user', () => {
    useProStore.setState({ status: 'yes' });
    const action = jest.fn();

    const { result } = renderHook(() => useProGate());
    result.current.requirePro(action);

    expect(result.current.isPro).toBe(true);
    expect(action).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('opens the Pro screen for a free user', () => {
    useProStore.setState({ status: 'no' });
    const action = jest.fn();

    const { result } = renderHook(() => useProGate());
    result.current.requirePro(action);

    expect(result.current.isPro).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/pro');
  });

  it('does nothing for a free user on Android, where Pro is not offered', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no' });
    const action = jest.fn();

    const { result } = renderHook(() => useProGate());
    result.current.requirePro(action);

    expect(action).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
