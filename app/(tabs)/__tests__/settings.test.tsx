import { render, screen, fireEvent, within } from '@testing-library/react-native';
import { Alert, Linking, Platform } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { useRouter } from 'expo-router';
import { useSettingsStore } from '../../../src/store/settings-store';
import { useProStore } from '../../../src/store/pro-store';
import { BELL_SOUND_IDS, BELL_SOUND_LABELS, isProSound } from '../../../src/types';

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

  it('opens the privacy policy', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Privacy Policy'));

    expect(openURL).toHaveBeenCalledWith(
      'https://coursebell.app/privacy/',
    );
    openURL.mockRestore();
  });

  it('opens the App Store review page from Rate CourseBell', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Rate CourseBell'));

    expect(openURL).toHaveBeenCalledWith(
      'https://apps.apple.com/app/id6759270803?action=write-review',
    );
    openURL.mockRestore();
  });

  it('opens the Play Store listing from Rate CourseBell on Android', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Rate CourseBell'));

    expect(openURL).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=app.coursebell',
    );
    openURL.mockRestore();
    os.restore();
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

  it('groups the thirty sounds under four headings in each picker', () => {
    render(<SettingsScreen />);

    for (const heading of ['Bells', 'Chimes', 'Alarms', 'Fun']) {
      expect(screen.getAllByText(heading)).toHaveLength(3);
    }
    expect(screen.getAllByText('Church Bell')).toHaveLength(3);
    expect(screen.getAllByText('Boing')).toHaveLength(3);
  });

  it('locks the eighteen Pro sounds for a free user (AC 13)', () => {
    useProStore.setState({ status: 'no', lastKnown: false });

    render(<SettingsScreen />);

    expect(screen.getAllByText('lock-closed')).toHaveLength(18 * 3);
  });

  it('lists only the twelve free sounds, unlocked, for a free user on Android', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no', lastKnown: false });

    render(<SettingsScreen />);

    expect(screen.queryAllByText('lock-closed')).toHaveLength(0);
    expect(screen.queryByText('Church Bell')).toBeNull();
    expect(screen.queryByText('Boing')).toBeNull();
    const free = BELL_SOUND_IDS.filter((id) => !isProSound(id));
    expect(free).toHaveLength(12);
    for (const id of free) {
      expect(screen.getAllByText(BELL_SOUND_LABELS[id])).toHaveLength(3);
    }
    for (const heading of ['Bells', 'Chimes', 'Alarms', 'Fun']) {
      expect(screen.getAllByText(heading)).toHaveLength(3);
    }
  });

  it('plays a locked sound, then opens the Pro screen without choosing it', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    const push = jest.fn();
    jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
    render(<SettingsScreen />);
    const player = jest.mocked(useAudioPlayer).mock.results[0].value;
    player.play.mockClear();

    fireEvent.press(screen.getAllByText('Church Bell')[0]);

    expect(player.play).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/pro');
    expect(useSettingsStore.getState().bellSounds.start).toBe('school-bell');
  });

  it('lets a Pro user choose a Pro sound, with nothing locked', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    render(<SettingsScreen />);

    expect(screen.queryAllByText('lock-closed')).toHaveLength(0);
    fireEvent.press(screen.getAllByText('Church Bell')[0]);

    expect(useSettingsStore.getState().bellSounds.start).toBe('church_bell');
  });

  it('keeps a refunded user’s Pro choice selected and locked, and says what rings', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    useSettingsStore.setState({ bellSounds: { ...defaultBellSounds, start: 'church_bell' } });

    render(<SettingsScreen />);

    const churchBells = screen.getAllByRole('button', { name: /Church Bell/ });
    const startRow = churchBells[0];
    expect(startRow.props.accessibilityState).toEqual({ selected: true });
    expect(within(startRow).getByText('lock-closed')).toBeTruthy();
    expect(within(startRow).getByText('checkmark-circle')).toBeTruthy();
    expect(churchBells.slice(1).every((row) => !row.props.accessibilityState.selected)).toBe(true);
    expect(screen.getByText('School Bell rings instead of Church Bell until Pro is unlocked again.')).toBeTruthy();
  });

  it('shows the hint only while a Pro choice rings the default', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    useSettingsStore.setState({ bellSounds: { ...defaultBellSounds, start: 'church_bell' } });
    const { unmount } = render(<SettingsScreen />);
    expect(screen.queryByText(/until Pro is unlocked again/)).toBeNull();
    unmount();

    useProStore.setState({ status: 'no', lastKnown: false });
    useSettingsStore.setState({ bellSounds: defaultBellSounds });
    render(<SettingsScreen />);
    expect(screen.queryByText(/until Pro is unlocked again/)).toBeNull();
  });

  it('never mentions unlocking Pro on Android, even with a Pro sound stored', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useProStore.setState({ status: 'no', lastKnown: false });
    useSettingsStore.setState({ bellSounds: { ...defaultBellSounds, start: 'church_bell' } });

    render(<SettingsScreen />);

    expect(screen.queryByText(/Pro/)).toBeNull();
  });

  describe('when a preview cannot play', () => {
    let warn: jest.SpyInstance;
    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => warn.mockRestore());

    const failNextPlay = () =>
      jest.mocked(useAudioPlayer).mock.results.at(-1)!.value.play.mockImplementationOnce(() => {
        throw new Error('audio session unavailable');
      });

    it('still chooses a free sound', () => {
      render(<SettingsScreen />);
      failNextPlay();

      fireEvent.press(screen.getAllByText('Chime')[0]);

      expect(useSettingsStore.getState().bellSounds.start).toBe('chime');
    });

    it('still opens the Pro screen for a locked sound', () => {
      useProStore.setState({ status: 'no', lastKnown: false });
      const push = jest.fn();
      jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
      render(<SettingsScreen />);
      failNextPlay();

      fireEvent.press(screen.getAllByText('Church Bell')[0]);

      expect(push).toHaveBeenCalledWith('/pro');
      expect(useSettingsStore.getState().bellSounds.start).toBe('school-bell');
    });
  });

  it('makes each picker’s title a heading', () => {
    render(<SettingsScreen />);
    const headings = screen.getAllByRole('header').map((h) => h.props.children);
    expect(headings).toEqual(expect.arrayContaining(['Period Start Sound', 'Warning Sound', 'Period End Sound']));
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
