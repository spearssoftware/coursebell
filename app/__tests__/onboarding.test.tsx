import { FlatList, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import { useSettingsStore } from '../../src/store/settings-store';
import OnboardingScreen from '../onboarding';

jest.mock('../../modules/exact-alarms', () => ({
  canScheduleExactAlarms: jest.fn(),
  openExactAlarmSettings: jest.fn(),
}));
const ExactAlarms = jest.requireMock('../../modules/exact-alarms') as {
  canScheduleExactAlarms: jest.Mock;
  openExactAlarmSettings: jest.Mock;
};

const mockGetPerms = Notifications.getPermissionsAsync as jest.Mock;
const mockRequestPerms = Notifications.requestPermissionsAsync as jest.Mock;

async function press(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByText(label));
  });
}

async function goToLastStep({ enableOnTheWay }: { enableOnTheWay: boolean }) {
  render(<OnboardingScreen />);
  await press('Next');
  await press('Next');
  if (enableOnTheWay) await press('Enable Notifications');
  await press('Next');
}

beforeEach(() => {
  jest.clearAllMocks();
  // The list is never laid out under Jest, so it cannot scroll to a step.
  jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
  mockGetPerms.mockResolvedValue({ status: 'undetermined' });
  mockRequestPerms.mockResolvedValue({ status: 'denied' });
  ExactAlarms.canScheduleExactAlarms.mockReturnValue(true);
  useSettingsStore.setState({ hasCompletedOnboarding: false });
});

afterEach(() => {
  jest.restoreAllMocks();
  mockGetPerms.mockResolvedValue({ status: 'granted' });
  mockRequestPerms.mockResolvedValue({ status: 'granted' });
});

describe('OnboardingScreen — Get Started', () => {
  it('asks for notifications on Android when the Enable button was skipped', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await goToLastStep({ enableOnTheWay: false });

    await press('Get Started');

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(true);
  });

  it('still finishes onboarding on Android when the request fails', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockRequestPerms.mockRejectedValue(new Error('no activity'));
    await goToLastStep({ enableOnTheWay: false });

    await press('Get Started');

    expect(warn).toHaveBeenCalledTimes(1);
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(true);
  });

  it('does not ask a second time on Android after the Enable button was used', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await goToLastStep({ enableOnTheWay: true });
    expect(mockRequestPerms).toHaveBeenCalledTimes(1);

    await press('Get Started');

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
  });

  it('does not ask on iOS, where the scheduler does', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await goToLastStep({ enableOnTheWay: false });

    await press('Get Started');

    expect(mockRequestPerms).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(true);
  });

  it('asks once when Get Started is tapped twice before the prompt is answered', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let answer: (value: { status: string }) => void = () => {};
    mockRequestPerms.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await goToLastStep({ enableOnTheWay: false });

    await press('Get Started');
    await press('Get Started');
    await act(async () => answer({ status: 'denied' }));

    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
  });
});

describe('OnboardingScreen — exact alarms step', () => {
  it('asks for Alarms & reminders when exact alarms are off', async () => {
    ExactAlarms.canScheduleExactAlarms.mockReturnValue(false);
    render(<OnboardingScreen />);
    await press('Next');
    await press('Next');
    await press('Next');

    expect(screen.getByText('Ring on the Minute')).toBeTruthy();
    await press('Allow Alarms & reminders');

    expect(ExactAlarms.openExactAlarmSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Allow Alarms & reminders')).toBeNull();
  });

  it('skips the step while exact alarms are allowed', async () => {
    render(<OnboardingScreen />);
    await press('Next');
    await press('Next');
    await press('Next');

    expect(screen.queryByText('Ring on the Minute')).toBeNull();
    expect(screen.getByText('Get Started')).toBeTruthy();
  });
});
