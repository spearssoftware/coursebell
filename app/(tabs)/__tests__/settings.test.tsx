import { Platform } from 'react-native';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';

jest.mock('../../../src/lib/bell-engine', () => ({
  scheduleBellNotifications: jest.fn(),
  requestNotificationPermissions: jest.fn(() => Promise.resolve(true)),
}));

import SettingsScreen from '../settings';

const defaultBellSounds = {
  start: 'school-bell' as const,
  warning: 'double-beep' as const,
  end: 'school-bell' as const,
};

const initialPro = useProStore.getState();

afterEach(() => {
  jest.restoreAllMocks();
  useProStore.setState(initialPro, true);
  useSettingsStore.setState({
    bellSounds: defaultBellSounds,
    warningMinutes: 2,
    notificationsEnabled: true,
    isLoaded: true,
  });
});

describe('SettingsScreen', () => {
  it('renders notification toggle', () => {
    useSettingsStore.setState({ notificationsEnabled: true, isLoaded: true });

    render(<SettingsScreen />);

    expect(screen.getByText('Bell Notifications')).toBeTruthy();
  });

  it('renders warning minutes control', () => {
    useSettingsStore.setState({ warningMinutes: 2, isLoaded: true });

    render(<SettingsScreen />);

    expect(screen.getByText('Minutes before end')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('renders all three sound picker sections', () => {
    useSettingsStore.setState({ bellSounds: defaultBellSounds, isLoaded: true });

    render(<SettingsScreen />);

    expect(screen.getByText('Period Start Sound')).toBeTruthy();
    expect(screen.getByText('Warning Sound')).toBeTruthy();
    expect(screen.getByText('Period End Sound')).toBeTruthy();
  });

  it('renders sound options in each picker', () => {
    useSettingsStore.setState({ bellSounds: defaultBellSounds, isLoaded: true });

    render(<SettingsScreen />);

    const schoolBells = screen.getAllByText('School Bell');
    expect(schoolBells.length).toBe(3);
  });

  it('shows checkmarks on selected bell sounds', () => {
    useSettingsStore.setState({
      bellSounds: { start: 'whistle', warning: 'whistle', end: 'whistle' },
      isLoaded: true,
    });

    render(<SettingsScreen />);

    const checkmarks = screen.getAllByText('checkmark-circle');
    expect(checkmarks.length).toBe(3);
  });

  it('previews the selected sound through the shared player', () => {
    render(<SettingsScreen />);

    const player = jest.mocked(useAudioPlayer).mock.results[0].value;
    player.replace.mockClear();
    player.play.mockClear();

    fireEvent.press(screen.getAllByText('Dinner Bell')[0]);

    expect(player.replace).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getAllByText('Chime')[0]);

    expect(player.replace).toHaveBeenCalledTimes(2);
    expect(player.play).toHaveBeenCalledTimes(2);
  });

  it('shows the holiday data licence under Acknowledgements', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    render(<SettingsScreen />);

    fireEvent.press(screen.getByText('Acknowledgements'));

    expect(alert).toHaveBeenCalledWith('Acknowledgements', expect.stringContaining('Permission is hereby granted, free of charge'));
    alert.mockRestore();
  });

  it('shows app version', () => {
    render(<SettingsScreen />);

    expect(screen.getByText('v1.0.0')).toBeTruthy();
  });

  it('offers Pro as the first row, reading Unlock for a free user (AC 13)', () => {
    useProStore.setState({ status: 'no', lastKnown: false });

    render(<SettingsScreen />);

    expect(screen.getByText('CourseBell Pro')).toBeTruthy();
    expect(screen.getByText('Unlock')).toBeTruthy();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('"Pro"')).toBeGreaterThan(-1);
    expect(tree.indexOf('"Pro"')).toBeLessThan(tree.indexOf('"Notifications"'));
    expect(screen.queryByText('Unlocked')).toBeNull();
  });

  it('reads Unlocked for a Pro user (AC 13)', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });

    render(<SettingsScreen />);

    expect(screen.getByText('Unlocked')).toBeTruthy();
  });

  it('reads Unlocked while the store is unknown but last said yes (AC 14)', () => {
    useProStore.setState({ status: 'unknown', lastKnown: true });

    render(<SettingsScreen />);

    expect(screen.getByText('Unlocked')).toBeTruthy();
  });

  it('has no Pro row on Android, where Pro is not offered', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no', lastKnown: false });

    render(<SettingsScreen />);

    expect(screen.queryByText('CourseBell Pro')).toBeNull();
    expect(screen.queryByText('Unlock')).toBeNull();
    expect(screen.getByText('Notifications')).toBeTruthy();
  });
});
