import { Alert } from 'react-native';
import { render, act } from '@testing-library/react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSettingsStore } from '../../src/store/settings-store';
import { useScheduleStore } from '../../src/store/schedule-store';
import ImportScreen from '../import';

const VALID = btoa('2|5|1:Math,08:00,08:50,7');
const replace = jest.fn();
let alert: jest.SpyInstance;

const press = async (label: string) => {
  const buttons = alert.mock.calls[alert.mock.calls.length - 1][2];
  await act(async () => {
    await buttons.find((b: { text: string }) => b.text === label).onPress();
  });
};

beforeEach(() => {
  replace.mockClear();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  (useRouter as jest.Mock).mockReturnValue({ replace });
});

afterEach(() => {
  alert.mockRestore();
  useSettingsStore.setState({ hasCompletedOnboarding: false });
});

describe.each([
  { onboarded: false, home: '/onboarding' },
  { onboarded: true, home: '/' },
])('ImportScreen with onboarding done: $onboarded', ({ onboarded, home }) => {
  beforeEach(() => useSettingsStore.setState({ hasCompletedOnboarding: onboarded }));

  it(`imports the schedule and goes to ${home}`, async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data: VALID });
    render(<ImportScreen />);

    await press('Import');
    await press('OK');

    expect(useScheduleStore.getState().days[1].periods[0].label).toBe('Math');
    expect(replace).toHaveBeenCalledWith(home);
  });

  it(`goes to ${home} when the import is cancelled`, async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data: VALID });
    render(<ImportScreen />);

    await press('Cancel');

    expect(replace).toHaveBeenCalledWith(home);
  });

  it.each([
    ['is missing', undefined],
    ['is not base64', '%%%'],
    ['is not a schedule', btoa('hello')],
  ])(`goes to ${home} when the link data %s`, async (_, data) => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ data });
    render(<ImportScreen />);

    await press('OK');

    expect(replace).toHaveBeenCalledWith(home);
  });
});
