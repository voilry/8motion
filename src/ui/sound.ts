/**
 * Minimal System tones. Off by default; the settings screen toggles the
 * module flag, and callers use the named cues rather than raw files.
 */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { setSoundEnabled, soundEnabled } from './feedbackPreferences';

export { setSoundEnabled, soundEnabled };

const sources = {
  tap: require('../../assets/sounds/tap.wav'),
  complete: require('../../assets/sounds/complete.wav'),
  big: require('../../assets/sounds/big.wav'),
} as const;

type SoundName = keyof typeof sources;
const players = new Map<SoundName, AudioPlayer>();

function playerFor(name: SoundName): AudioPlayer {
  let player = players.get(name);
  if (!player) {
    player = createAudioPlayer(sources[name]);
    player.loop = false;
    players.set(name, player);
  }
  return player;
}

function play(name: SoundName) {
  if (!soundEnabled()) return;
  try {
    const player = playerFor(name);
    void player.seekTo(0).finally(() => {
      player.play();
    });
  } catch {
    // Sound is a small reward, never a blocker.
  }
}

export const sound = {
  select: () => play('tap'),
  questComplete: () => play('complete'),
  bigMoment: () => play('big'),
} as const;
