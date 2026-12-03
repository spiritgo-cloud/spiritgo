import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSoundStateForTests,
  clampSoundVolume,
  isNotificationAudioUnlocked,
  loadStoredSoundVolume,
  NOTIFICATION_SOUND_PATH,
  playNotificationSound,
  primeNotificationAudio,
  setStoredSoundVolume,
  SOUND_VOLUME_STORAGE_KEY,
  testNotificationSound,
} from './sound';

describe('sound utility', () => {
  afterEach(() => {
    __resetSoundStateForTests();
    window.localStorage.removeItem(SOUND_VOLUME_STORAGE_KEY);
    vi.unstubAllGlobals();
  });

  it('plays the configured MP3 notification with volume scaling and cooldown protection', async () => {
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();
    const audioInstances: Array<{
      src: string;
      muted: boolean;
      volume: number;
      currentTime: number;
    }> = [];

    class MockAudio {
      src: string;
      preload = '';
      muted = false;
      volume = 1;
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

    // Volume persistence and scaling (45% -> 0.45)
    expect(clampSoundVolume(140)).toBe(100);
    expect(clampSoundVolume(-10)).toBe(0);
    expect(setStoredSoundVolume(45)).toBe(45);
    expect(loadStoredSoundVolume()).toBe(45);

    expect(playNotificationSound(5000)).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(2);
    expect(audioInstances[0].muted).toBe(false);
    expect(audioInstances[0].volume).toBeCloseTo(0.45);

    // 0% volume skips playback cleanly
    expect(playNotificationSound(7000, 0)).toBe(false);
    expect(playSpy).toHaveBeenCalledTimes(2);

    // Burst call within 1200ms cooldown is skipped
    expect(playNotificationSound(5500)).toBe(false);
    expect(playSpy).toHaveBeenCalledTimes(2);

    // Call after cooldown plays again
    expect(playNotificationSound(6300)).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(3);

    // Explicit testNotificationSound bypasses cooldown
    expect(testNotificationSound(75)).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(4);
    expect(audioInstances[0].volume).toBeCloseTo(0.75);
  });

  it('keeps audioUnlocked false if browser rejects priming so later interactions retry cleanly', async () => {
    const playSpy = vi
      .fn()
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValueOnce(undefined);

    class MockAudio {
      preload = '';
      muted = false;
      volume = 1;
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
