/**
 * Boot failure surface (T5.1/T11.5): generic retry vs guided corruption
 * backup-then-reset with explicit confirmation.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { BootError } from '../BootError';
import { DatabaseCorruptionError } from '@/data/db/integrity';
import { DatabaseRecoveryError } from '@/services/dbRecovery';

jest.mock('@/ui/core/Core', () => ({
  Core: () => null,
}));

describe('BootError', () => {
  it('shows retry copy for an ordinary startup failure', async () => {
    const onRetry = jest.fn();
    await render(<BootError error={new Error('no such table')} onRetry={onRetry} />);
    expect(screen.getByText('Start-up failed.')).toBeTruthy();
    expect(screen.getByText('Try again. If it keeps failing, close and reopen the app.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Try again'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('offers backup-then-reset for a damaged database', async () => {
    const onRetry = jest.fn();
    const onRecoverCorrupt = jest.fn(async () => undefined);
    await render(
      <BootError
        error={new DatabaseCorruptionError('malformed')}
        onRetry={onRetry}
        onRecoverCorrupt={onRecoverCorrupt}
      />,
    );
    expect(screen.getByText('The database is damaged.')).toBeTruthy();
    expect(screen.getByText(/Progress, plans and settings cannot be read/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Back up and reset'));
    expect(onRecoverCorrupt).not.toHaveBeenCalled();

    expect(screen.getByText('Back up and reset?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Cancel'));
    expect(screen.getByText('The database is damaged.')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Back up and reset'));
    await fireEvent.press(screen.getByLabelText('Back up and reset'));
    await waitFor(() => expect(onRecoverCorrupt).toHaveBeenCalledTimes(1));
  });

  it('reports a backup failure without claiming progress was cleared', async () => {
    const onRecoverCorrupt = jest.fn(async () => {
      throw new DatabaseRecoveryError(
        'backup',
        '20261222-090507',
        'The damaged database could not be backed up. Nothing was deleted.',
      );
    });
    await render(
      <BootError
        error={new DatabaseCorruptionError('malformed')}
        onRetry={jest.fn()}
        onRecoverCorrupt={onRecoverCorrupt}
      />,
    );
    await fireEvent.press(screen.getByLabelText('Back up and reset'));
    await fireEvent.press(screen.getByLabelText('Back up and reset'));
    await waitFor(() => expect(screen.getByText('Reset failed.')).toBeTruthy());
    expect(
      screen.getByText('The damaged database could not be backed up. Nothing was deleted.'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Try again')).toBeTruthy();
  });

  it('does not offer recovery when no recovery handler is wired', async () => {
    await render(
      <BootError error={new DatabaseCorruptionError('malformed')} onRetry={jest.fn()} />,
    );
    expect(screen.getByText('Start-up failed.')).toBeTruthy();
  });
});
