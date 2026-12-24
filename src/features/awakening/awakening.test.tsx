/**
 * Smoke test for the awakening flow: opening → assessment → letter → goals →
 * mode → persona → permissions → schedule → the planning pulse. Runs against
 * a real in-memory SQLite so persistence and resume behavior are real.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SqlDatabase } from '@/data/db/driver';
import { freshTestDb } from '@/data/testUtils';
import { loadAwakeningDraft } from '@/services/onboarding';
import { readSchedule } from '@/services/appSettings';
import { ProgressRepo } from '@/data/repositories/progress';
import { AwakeningScreen } from './AwakeningScreen';

let mockDb: SqlDatabase;

jest.mock('@/services/permissionAdapters', () => ({
  usageAccessAdapter: { getStatus: async () => 'unavailable' as const },
  batteryAdapter: { getStatus: async () => 'unavailable' as const },
  healthAdapter: { getStatus: async () => 'unavailable' as const },
  notificationAdapter: {
    getStatus: async () => 'unknown' as const,
    request: async () => 'denied' as const,
    openSettings: jest.fn(async () => undefined),
  },
}));

jest.mock('@/data/db/singleton', () => ({
  getDatabase: () => mockDb,
}));
jest.mock('@/ui/Background', () => ({
  Background: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));
jest.mock('@/ui/core/Core', () => ({
  Core: () => null,
}));
jest.mock('@/ui/haptics', () => ({
  haptics: {
    select: jest.fn(),
    press: jest.fn(),
    accept: jest.fn(),
    questComplete: jest.fn(),
    bigMoment: jest.fn(),
    interrupt: jest.fn(),
  },
}));
jest.mock('@/state/hydrate', () => ({
  hydrateFromDatabase: jest.fn(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

beforeEach(() => {
  mockDb = freshTestDb();
});

describe('Awakening flow', () => {
  it('walks from opening to the final scene, persisting every choice', async () => {
    await render(<AwakeningScreen />);

    // Opening → assessment question 1
    expect(screen.getByText('Something woke up.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('awakening-begin'));
    expect(loadAwakeningDraft(mockDb).step).toBe(1);

    // Question 1 (pills)
    expect(screen.getByText('Question 1 of 5')).toBeTruthy();
    await fireEvent.press(screen.getByText('My phone'));
    expect(loadAwakeningDraft(mockDb).step).toBe(2);
    expect(
      loadAwakeningDraft(mockDb).answers[
        'What do you reach for when you should be doing the thing?'
      ],
    ).toBe('My phone');

    // Question 2 (pills)
    await fireEvent.press(screen.getByText('Late night'));
    expect(loadAwakeningDraft(mockDb).step).toBe(3);

    // Question 3 (short text)
    await fireEvent.changeText(screen.getByTestId('assessment-answer'), 'the half-built app');
    await fireEvent.press(screen.getByTestId('assessment-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(4);
    expect(loadAwakeningDraft(mockDb).answers['What did you start and never finish?']).toBe(
      'the half-built app',
    );

    // Question 4 (pills)
    await fireEvent.press(screen.getByText('Not enough'));
    expect(loadAwakeningDraft(mockDb).step).toBe(5);

    // Question 5 (short text)
    await fireEvent.changeText(screen.getByTestId('assessment-answer'), 'finishing the book');
    await fireEvent.press(screen.getByTestId('assessment-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(6);

    // The letter
    await fireEvent.changeText(screen.getByTestId('letter-input'), 'Dear me, stop drifting.');
    expect(loadAwakeningDraft(mockDb).letter).toBe('Dear me, stop drifting.');
    await fireEvent.press(screen.getByTestId('letter-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(7);

    // Goals
    await fireEvent.changeText(screen.getByTestId('goal-1'), 'Read 20 pages a day');
    await fireEvent.changeText(screen.getByTestId('goal-2'), 'Sleep by 23:30');
    await fireEvent.press(screen.getByTestId('goals-continue'));
    expect(loadAwakeningDraft(mockDb).goals).toEqual(['Read 20 pages a day', 'Sleep by 23:30']);
    expect(loadAwakeningDraft(mockDb).step).toBe(8);

    // Mode — Hard persists to the progress row, and the draft
    await fireEvent.press(screen.getByTestId('mode-hard'));
    expect(new ProgressRepo(mockDb).get().mode).toBe('hard');
    expect(loadAwakeningDraft(mockDb).mode).toBe('hard');
    await fireEvent.press(screen.getByTestId('mode-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(9);

    // Persona
    await fireEvent.press(screen.getByTestId('persona-sarcastic'));
    expect(new ProgressRepo(mockDb).get().persona).toBe('sarcastic');
    await fireEvent.press(screen.getByTestId('persona-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(10);

    // Permissions: unavailable native paths continue; Voice can be skipped.
    await fireEvent.press(screen.getByTestId('permission-usage-continue'));
    await fireEvent.press(screen.getByTestId('permission-battery-continue'));
    await fireEvent.press(screen.getByTestId('permission-notifications-skip'));
    await fireEvent.press(screen.getByTestId('permission-health-continue'));
    const perms = loadAwakeningDraft(mockDb).permissionStates;
    expect(perms).toEqual({
      usage: 'unavailable',
      battery: 'unavailable',
      notifications: 'skipped',
      health: 'unavailable',
    });
    expect(loadAwakeningDraft(mockDb).step).toBe(14);

    // Schedule: invalid time keeps us here, valid input persists
    await fireEvent.changeText(screen.getByTestId('schedule-reveal'), '25:99');
    expect(readSchedule(mockDb).morningRevealTime).toBe('07:00');
    await fireEvent.changeText(screen.getByTestId('schedule-reveal'), '06:45');
    expect(readSchedule(mockDb).morningRevealTime).toBe('06:45');
    await fireEvent.press(screen.getByTestId('schedule-continue'));
    expect(loadAwakeningDraft(mockDb).step).toBe(15);

    // The planning pulse offers the final way in
    expect(screen.getByText('Everything is in.')).toBeTruthy();
    expect(screen.getByTestId('awakening-enter')).toBeTruthy();
  });

  it('resumes at the persisted step after a simulated kill', async () => {
    // Seed a mid-flow draft: two answers given, letter written, at the mode scene.
    const { saveAwakeningDraft } = jest.requireActual(
      '@/services/onboarding',
    ) as typeof import('@/services/onboarding');
    saveAwakeningDraft(mockDb, {
      step: 8,
      answers: { 'What do you reach for when you should be doing the thing?': 'My phone' },
      letter: 'Dear me, again.',
      goals: ['Run'],
    });

    await render(<AwakeningScreen />);
    expect(screen.getByText('How hard should it push?')).toBeTruthy();
  });
});
