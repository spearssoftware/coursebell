import { render, screen } from '@testing-library/react-native';
import { PeriodRow } from '../PeriodRow';
import type { Period } from '../../types';

const period: Period = {
  id: 'p-1',
  label: 'Period 1',
  startTime: '08:00',
  endTime: '08:50',
  sortOrder: 0,
  bellAtStart: true,
  bellAtEnd: true,
  bellBeforeEnd: false,
};

describe('PeriodRow', () => {
  it('shows a swatch for a colour', () => {
    render(<PeriodRow period={{ ...period, colour: 'amber' }} />);
    expect(screen.getByLabelText('Colour: Amber')).toBeTruthy();
  });

  it('shows no swatch without a colour or for an unknown stored one', () => {
    render(<PeriodRow period={period} />);
    render(<PeriodRow period={{ ...period, colour: 'mauve' as Period['colour'] }} />);
    expect(screen.queryByLabelText(/^Colour:/)).toBeNull();
  });

  it('shows the bell icon for a period whose only bell is its extra warning', () => {
    render(<PeriodRow period={{ ...period, bellAtStart: false, bellAtEnd: false, extraWarningMinutes: 5 }} />);
    expect(screen.getByText('notifications')).toBeTruthy();
  });

  it('shows no bell icon for a period with no bells', () => {
    render(<PeriodRow period={{ ...period, bellAtStart: false, bellAtEnd: false }} />);
    expect(screen.queryByText('notifications')).toBeNull();
  });
});
