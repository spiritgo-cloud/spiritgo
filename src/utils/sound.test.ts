import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSoundStateForTests,
  isNotificationAudioUnlocked,
  NOTIFICATION_SOUND_PATH,
  playNotificationSound,
  primeNotificationAudio,
} from './sound';

describe('sound utility', () => {
  afterEach(() => {
    __resetSoundStateForTests();
    vi.unstubAllGlobals();
  });

  it('plays the configured MP3 notification with cooldown protection against double bursts', async () => {
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();
    const audioInstances: Array<{ src: string; muted: boolean; currentTime: number }> = [];

    class MockAudio {
      src: string;
      preload = '';
      muted = false;
      currentTime = 0;
      play = playSpy;
      pause = pauseSpy;
      constructor(src: string) {
        this.src = src;
        audioInstances.push(this);
      }
    }

    vi.stubGlobal('Audio', MockAudio);

    expect(isNotificationAudioUnlocked()).toBe(false);
    const unlocked = await primeNotificationAudio();
    expect(unlocked).toBe(true);
    expect(isNotificationAudioUnlocked()).toBe(true);
    expect(audioInstances[0]?.src).toBe(NOTIFICATION_SOUND_PATH);
    expect(playSpy).toHaveBeenCalledTimes(1);

    // Real notification plays right after priming (priming does not consume cooldown)
    expect(playNotificationSound(5000)).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(2);
    expect(audioInstances[0].muted).toBe(false);

    // Burst call within 1200ms cooldown is skipped
    expect(playNotificationSound(5500)).toBe(false);
    expect(playSpy).toHaveBeenCalledTimes(2);

    // Call after cooldown plays again
    expect(playNotificationSound(6300)).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(3);
  });

  it('keeps audioUnlocked false if browser rejects priming so later interactions retry cleanly', async () => {
    const playSpy = vi
      .fn()
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValueOnce(undefined);

    class MockAudio {
      preload = '';
      muted = false;
      currentTime = 0;
      play = playSpy;
      pause = vi.fn();
    }

    vi.stubGlobal('Audio', MockAudio);

    expect(await primeNotificationAudio()).toBe(false);
    expect(isNotificationAudioUnlocked()).toBe(false);

    expect(await primeNotificationAudio()).toBe(true);
    expect(isNotificationAudioUnlocked()).toBe(true);
  });
});
