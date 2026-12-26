import { Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useRouter } from 'expo-router';
import { useAudioPlayer } from 'expo-audio';
import { useProStore } from '../../store/pro-store';
import { PeriodEditor } from '../PeriodEditor';
import type { Period } from '../../types';

const period: Period = {
  id: 'p-1',
  label: 'Period 1',
  startTime: '08:00',
  endTime: '08:50',
  sortOrder: 0,
  bellAtStart: true,
  bellAtEnd: true,
  bellBeforeEnd: true,
};

const push = jest.fn();
const onUpdate = jest.fn();
const initialPro = useProStore.getState();

function renderEditor(periods: Period[] = [period]) {
  return render(
    <PeriodEditor
      name="Monday"
      periods={periods}
      warningMinutes={2}
      timeBetweenPeriods={0}
      onAdd={jest.fn()}
      onUpdate={onUpdate}
      onDelete={jest.fn()}
      copySources={[]}
      onCopyFrom={jest.fn()}
      copyModalVisible={false}
      onCloseCopyModal={jest.fn()}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
});

afterEach(() => {
  jest.restoreAllMocks();
  useProStore.setState(initialPro, true);
});

describe('PeriodEditor — free user (AC 13)', () => {
  beforeEach(() => useProStore.setState({ status: 'no', lastKnown: false }));

  it('shows one locked "Pro options" row on each period card and no options', () => {
    renderEditor([period, { ...period, id: 'p-2', label: 'Period 2', sortOrder: 1 }]);

    expect(screen.getAllByText('Pro options')).toHaveLength(2);
    expect(screen.getAllByText('lock-closed')).toHaveLength(2);
    expect(screen.queryByText('Sound')).toBeNull();
    expect(screen.queryByText('Extra warning')).toBeNull();
    expect(screen.queryByText('Colour')).toBeNull();
  });

  it('shows no Pro options row on Android, where Pro is not offered', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    renderEditor();

    expect(screen.queryByText('Pro options')).toBeNull();
    expect(screen.queryAllByText('lock-closed')).toHaveLength(0);
    expect(screen.getByDisplayValue('Period 1')).toBeTruthy();
  });

  it('opens the Pro screen from the locked row', () => {
    renderEditor();

    fireEvent.press(screen.getByText('Pro options'));

    expect(push).toHaveBeenCalledWith('/pro');
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('keeps a refunded user’s stored options without showing them', () => {
    renderEditor([{ ...period, soundOverride: 'whistle', extraWarningMinutes: 5, colour: 'red' }]);

    expect(screen.getByText('Pro options')).toBeTruthy();
    expect(screen.queryByText('Whistle')).toBeNull();
    expect(screen.queryByText('5 min')).toBeNull();
  });
});

describe('PeriodEditor — Pro user', () => {
  beforeEach(() => useProStore.setState({ status: 'yes', lastKnown: true }));

  it('shows Sound, Extra warning and Colour and nothing locked', () => {
    renderEditor();

    expect(screen.getByText('Sound')).toBeTruthy();
    expect(screen.getByText('Default')).toBeTruthy();
    expect(screen.getByText('Extra warning')).toBeTruthy();
    expect(screen.getByText('Off')).toBeTruthy();
    expect(screen.getByText('Colour')).toBeTruthy();
    expect(screen.queryByText('Pro options')).toBeNull();
    expect(screen.queryByText('lock-closed')).toBeNull();
  });

  it('shows a period’s stored options', () => {
    renderEditor([{ ...period, soundOverride: 'eight-bit', extraWarningMinutes: 10, colour: 'green' }]);

    expect(screen.getByText('8-Bit')).toBeTruthy();
    expect(screen.getByText('10 min')).toBeTruthy();
    expect(screen.getByLabelText('Green').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByLabelText('None').props.accessibilityState).toEqual({ selected: false });
  });

  describe('extra warning stepper', () => {
    it('turns on at 1 minute', () => {
      renderEditor();
      fireEvent.press(screen.getByLabelText('Longer extra warning'));
      expect(onUpdate).toHaveBeenCalledWith('p-1', { extraWarningMinutes: 1 });
    });

    it('turns off below 1 minute', () => {
      renderEditor([{ ...period, extraWarningMinutes: 1 }]);
      fireEvent.press(screen.getByLabelText('Shorter extra warning'));
      expect(onUpdate).toHaveBeenCalledWith('p-1', { extraWarningMinutes: undefined });
    });

    it('steps down by a minute', () => {
      renderEditor([{ ...period, extraWarningMinutes: 10 }]);
      fireEvent.press(screen.getByLabelText('Shorter extra warning'));
      expect(onUpdate).toHaveBeenCalledWith('p-1', { extraWarningMinutes: 9 });
    });

    it('stops at Off and at 15 minutes', () => {
      const { rerender } = renderEditor();
      fireEvent.press(screen.getByLabelText('Shorter extra warning'));
      rerender(
        <PeriodEditor
          name="Monday"
          periods={[{ ...period, extraWarningMinutes: 15 }]}
          warningMinutes={2}
          timeBetweenPeriods={0}
          onAdd={jest.fn()}
          onUpdate={onUpdate}
          onDelete={jest.fn()}
          copySources={[]}
          onCopyFrom={jest.fn()}
          copyModalVisible={false}
          onCloseCopyModal={jest.fn()}
        />,
      );
      fireEvent.press(screen.getByLabelText('Longer extra warning'));
      expect(onUpdate).not.toHaveBeenCalled();
    });
  });

  it('sets and clears the colour', () => {
    renderEditor([{ ...period, colour: 'red' }]);

    fireEvent.press(screen.getByLabelText('Indigo'));
    fireEvent.press(screen.getByLabelText('None'));

    expect(onUpdate.mock.calls).toEqual([
      ['p-1', { colour: 'indigo' }],
      ['p-1', { colour: undefined }],
    ]);
  });

  it('picks a sound from all thirty, grouped, plays it, and goes back to Default', () => {
    const player = jest.mocked(useAudioPlayer)(null);
    renderEditor();

    fireEvent.press(screen.getByLabelText('Sound: Default'));
    const options = screen.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected !== undefined);
    // Default, the thirty sounds, and the nine colour choices behind the modal.
    expect(screen.getByText('School Bell')).toBeTruthy();
    expect(screen.getByText('Boing')).toBeTruthy();
    expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual(['Bells', 'Chimes', 'Alarms', 'Fun']);
    expect(options.length).toBe(1 + 30 + 9);

    fireEvent.press(screen.getByText('Whistle'));
    expect(onUpdate).toHaveBeenLastCalledWith('p-1', { soundOverride: 'whistle' });
    expect(player.replace).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledTimes(1);

    // The card's row still reads Default too; the modal's option is the last.
    const defaults = screen.getAllByText('Default');
    expect(defaults).toHaveLength(2);
    fireEvent.press(defaults[1]);
    expect(onUpdate).toHaveBeenLastCalledWith('p-1', { soundOverride: undefined });
    expect(player.play).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByText('Done'));
    expect(screen.queryByText('School Bell')).toBeNull();
  });

  it('changes nothing when Pro is refunded while the editor is open', () => {
    renderEditor();
    // The store changes without a re-render reaching the card yet.
    useProStore.setState({ status: 'no', lastKnown: false });

    fireEvent.press(screen.getByLabelText('Longer extra warning'));
    fireEvent.press(screen.getByLabelText('Blue'));

    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('shows stored values the bells would ignore as Default and Off', () => {
    renderEditor([{ ...period, soundOverride: 'constructor' as Period['soundOverride'], extraWarningMinutes: 20 }]);

    expect(screen.getByText('Default')).toBeTruthy();
    expect(screen.getByText('Off')).toBeTruthy();
  });

  it('closes the sound picker from the backdrop but not from its title', () => {
    renderEditor();
    fireEvent.press(screen.getByLabelText('Sound: Default'));

    fireEvent.press(screen.getByText('Every bell of this period uses it. Default uses the Settings sounds.'));
    expect(screen.getByText('School Bell')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('School Bell')).toBeNull();
  });

  it('does not reopen the sound picker after a refund and a new purchase', () => {
    renderEditor();
    fireEvent.press(screen.getByLabelText('Sound: Default'));
    expect(screen.getByText('School Bell')).toBeTruthy();

    act(() => useProStore.setState({ status: 'no', lastKnown: false }));
    expect(screen.getByText('Pro options')).toBeTruthy();
    act(() => useProStore.setState({ status: 'yes', lastKnown: true }));

    expect(screen.getByText('Sound')).toBeTruthy();
    expect(screen.queryByText('School Bell')).toBeNull();
  });
});

describe('PeriodEditor — AM/PM warning and the extra warning', () => {
  const night: Period = { ...period, startTime: '01:00', endTime: '01:50', bellAtStart: false, bellAtEnd: false, bellBeforeEnd: false, extraWarningMinutes: 10 };

  it('warns a Pro user about an extra warning that rings at night', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    renderEditor([night]);
    expect(screen.getByText(/A bell rings at 1:40 AM, in the middle of the night/)).toBeTruthy();
  });

  it('does not warn a free user about a stored extra warning that does not ring', () => {
    useProStore.setState({ status: 'no', lastKnown: false });
    renderEditor([night]);
    expect(screen.queryByText(/middle of the night/)).toBeNull();
  });

  it('names the earliest night-time bell', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    renderEditor([{ ...night, bellBeforeEnd: true }]);
    expect(screen.getByText(/A bell rings at 1:40 AM/)).toBeTruthy();
  });

  it('says both warning bells will not ring when the end is before the start', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    renderEditor([{ ...night, bellBeforeEnd: true, startTime: '13:00', endTime: '01:50' }]);
    expect(screen.getByText(/Its warning bells won't ring until this is fixed/)).toBeTruthy();
  });

  it('says an extra warning will not ring when the end is before the start', () => {
    useProStore.setState({ status: 'yes', lastKnown: true });
    renderEditor([{ ...night, startTime: '13:00', endTime: '01:50' }]);
    expect(screen.getByText(/Its warning bell won't ring until this is fixed/)).toBeTruthy();
  });
});
