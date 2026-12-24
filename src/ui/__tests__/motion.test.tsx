/**
 * Ambient motion gating (design.md 17, T11.1/T11.2): Background and Core stop
 * animating when unfocused, backgrounded, or reduced motion is on.
 */
import React from 'react';
import { AppState } from 'react-native';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import * as Reanimated from 'react-native-reanimated';

import { Background } from '../Background';
import { Core } from '../core/Core';
import { useReducedMotion } from '../useReducedMotion';
import { ambientMotionActive, useScreenActive } from '../useScreenActive';

jest.mock('expo-router', () => ({
  useIsFocused: jest.fn(() => true),
}));
jest.mock('../useReducedMotion', () => ({
  useReducedMotion: jest.fn(() => false),
}));
jest.mock('react-native-reanimated', () => ({
  Easing: {
    linear: (x: number) => x,
    inOut: (fn: (x: number) => number) => fn,
    sin: (x: number) => x,
  },
  cancelAnimation: jest.fn(),
  useDerivedValue: (fn: () => unknown) => ({ value: fn() }),
  useSharedValue: (initial: unknown) => ({ value: initial }),
  withRepeat: jest.fn((value: unknown) => value),
  withSpring: jest.fn((value: unknown) => value),
  withTiming: jest.fn((value: unknown) => value),
}));
jest.mock('@shopify/react-native-skia', () => {
  const ReactLib = jest.requireActual('react') as typeof import('react');
  const { View } = jest.requireActual('react-native') as typeof import('react-native');
  const Box = (props: { children?: React.ReactNode }) =>
    ReactLib.createElement(View, null, props.children);
  return {
    Canvas: Box,
    Fill: Box,
    FractalNoise: Box,
    Group: Box,
    LinearGradient: Box,
    Path: Box,
    RadialGradient: Box,
    Rect: Box,
    Skia: { Path: { Polygon: () => ({}) } },
    vec: (x: number, y: number) => ({ x, y }),
  };
});

const mockWithRepeat = Reanimated.withRepeat as jest.Mock;
const mockWithTiming = Reanimated.withTiming as jest.Mock;
const mockWithSpring = Reanimated.withSpring as jest.Mock;
const mockCancel = Reanimated.cancelAnimation as jest.Mock;
const mockUseReducedMotion = useReducedMotion as jest.Mock;
const mockUseIsFocused = useIsFocused as jest.Mock;

type Listener = (state: string) => void;
let listeners: Listener[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  listeners = [];
  mockUseReducedMotion.mockReturnValue(false);
  mockUseIsFocused.mockReturnValue(true);
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_event: string, handler: Listener) => {
    listeners.push(handler);
    return { remove: jest.fn() };
  }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ambientMotionActive', () => {
  it.each([
    [true, true, false, true],
    [false, true, false, false],
    [true, false, false, false],
    [true, true, true, false],
  ])('screen=%s app=%s reduce=%s -> %s', (screenActive, appActive, reduce, expected) => {
    expect(ambientMotionActive(screenActive, appActive, reduce)).toBe(expected);
  });
});

describe('useScreenActive', () => {
  it('is true only while focused and the app is in the foreground', async () => {
    mockUseIsFocused.mockReturnValue(true);
    const { result } = await renderHook(() => useScreenActive());
    expect(result.current).toBe(true);

    await act(async () => {
      listeners.forEach((l) => l('background'));
    });
    expect(result.current).toBe(false);

    await act(async () => {
      listeners.forEach((l) => l('active'));
    });
    expect(result.current).toBe(true);

    mockUseIsFocused.mockReturnValue(false);
    const { result: covered } = await renderHook(() => useScreenActive());
    expect(covered.current).toBe(false);
  });
});

describe('Background ambient motion', () => {
  it('drifts while active and pauses when active={false}', async () => {
    const view = await render(<Background glow={0.08} active />);
    expect(mockWithRepeat).toHaveBeenCalled();

    mockWithRepeat.mockClear();
    mockCancel.mockClear();
    await view.rerender(<Background glow={0.08} active={false} />);
    expect(mockWithRepeat).not.toHaveBeenCalled();
    expect(mockCancel).toHaveBeenCalled();
  });

  it('pauses while backgrounded and when reduced motion is on', async () => {
    const view = await render(<Background glow={0.08} />);
    mockWithRepeat.mockClear();

    await act(async () => {
      listeners.forEach((l) => l('background'));
    });
    expect(mockWithRepeat).not.toHaveBeenCalled();

    mockUseReducedMotion.mockReturnValue(true);
    await view.rerender(<Background glow={0.08} />);
    expect(mockWithRepeat).not.toHaveBeenCalled();
  });
});

describe('Core ambient motion', () => {
  it('breathes while active and pauses when active={false}', async () => {
    const view = await render(<Core state="quest" fill={0.4} size={120} active />);
    expect(mockWithRepeat).toHaveBeenCalled();
    expect(mockWithTiming).toHaveBeenCalled();

    mockWithRepeat.mockClear();
    mockWithTiming.mockClear();
    await view.rerender(<Core state="quest" fill={0.4} size={120} active={false} />);
    expect(mockWithRepeat).not.toHaveBeenCalled();
    expect(mockWithTiming).not.toHaveBeenCalled();
    expect(mockWithSpring).not.toHaveBeenCalled();
  });

  it('does not animate with reduced motion on', async () => {
    mockUseReducedMotion.mockReturnValue(true);
    await render(<Core state="planning" size={120} />);
    expect(mockWithRepeat).not.toHaveBeenCalled();
    expect(mockWithTiming).not.toHaveBeenCalled();
    expect(mockWithSpring).not.toHaveBeenCalled();
  });

  it('does not animate when the app leaves the foreground', async () => {
    await render(<Core state="boss" size={120} />);
    mockWithRepeat.mockClear();
    await act(async () => {
      listeners.forEach((l) => l('background'));
    });
    expect(mockWithRepeat).not.toHaveBeenCalled();
  });

  it('exposes state-specific labels and pressable state', async () => {
    const onPress = jest.fn();
    await render(<Core state="quest" onPress={onPress} />);
    const node = screen.getByLabelText('Quest in progress');
    expect(node.props.accessibilityRole).toBe('button');
    expect(node.props.accessibilityState).toEqual({ disabled: false });
  });
});
