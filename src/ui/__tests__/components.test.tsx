import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from '../Button';
import { Chip } from '../Chip';
import { Numeral } from '../Numeral';
import { Switch } from '../Switch';
import { Text } from '../Text';

describe('Button', () => {
  it('renders label and fires onPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Begin" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire when disabled and reports disabled state', async () => {
    const onPress = jest.fn();
    await render(<Button label="Begin" onPress={onPress} disabled />);
    const btn = screen.getByRole('button');
    expect(btn.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('exposes the label as its accessible name', async () => {
    await render(<Button label="Close the day" onPress={() => {}} />);
    expect(screen.getByLabelText('Close the day')).toBeTruthy();
  });
});

describe('Chip', () => {
  it('fires onPress when interactive', async () => {
    const onPress = jest.fn();
    await render(<Chip label="+40 xp" variant="reward" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Switch', () => {
  it('toggles and reports state', async () => {
    const onValueChange = jest.fn();
    await render(<Switch value={false} onValueChange={onValueChange} accessibilityLabel="Sound" />);
    fireEvent.press(screen.getByRole('switch'));
    expect(onValueChange).toHaveBeenCalledWith(true);
  });
});

describe('Numeral', () => {
  it('renders value and unit with an accessible label', async () => {
    await render(<Numeral value={12} unit="xp" />);
    expect(screen.getByLabelText('12 xp')).toBeTruthy();
  });
});

describe('Text', () => {
  it('warns in dev on all-caps strings of 4+ letters', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await render(<Text>QUEST COMPLETE</Text>);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('sentence case'));
    warn.mockRestore();
  });

  it('does not warn on sentence case', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await render(<Text>Quest complete</Text>);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
