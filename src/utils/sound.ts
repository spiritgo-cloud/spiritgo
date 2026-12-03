// Pemutar suara notifikasi resmi SpiritGo menggunakan aset MP3 di public/sounds/notification.mp3
// Menggunakan Web Audio API (AudioContext + GainNode) agar kontrol volume 0-100%
// bekerja konsisten di Desktop, Android, dan iOS Safari, dengan fallback HTMLAudioElement.

export const NOTIFICATION_SOUND_PATH = '/sounds/notification.mp3';
export const SOUND_VOLUME_STORAGE_KEY = 'spiritgo_sound_volume_v1';
const SOUND_COOLDOWN_MS = 1200;
const MAX_WEB_AUDIO_GAIN = 1.5;

let sharedAudio: HTMLAudioElement | null = null;
let sharedCtx: AudioContext | null = null;
let decodedBuffer: AudioBuffer | null = null;
let decodingPromise: Promise<AudioBuffer | null> | null = null;
let audioUnlocked = false;
let lastPlayedAtMs = 0;
let currentVolumePercent = 100;

export function clampSoundVolume(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function loadStoredSoundVolume(): number {
  if (typeof window === 'undefined') return currentVolumePercent;
  try {
    const raw = window.localStorage.getItem(SOUND_VOLUME_STORAGE_KEY);
    if (raw === null) return 100;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 100;
    currentVolumePercent = clampSoundVolume(parsed);
    return currentVolumePercent;
  } catch {
    return 100;
  }
}

export function setStoredSoundVolume(value: number): number {
  const clamped = clampSoundVolume(value);
  currentVolumePercent = clamped;
  if (sharedAudio) {
    sharedAudio.volume = clamped / 100;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // Abaikan bila storage penuh/terkunci
    }
  }
  return clamped;
}

function getAudioContextClass(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  return sharedCtx;
}

function preloadDecodedBuffer(): Promise<AudioBuffer | null> {
  if (decodedBuffer) return Promise.resolve(decodedBuffer);
  if (decodingPromise) return decodingPromise;
  const ctx = getOrCreateAudioContext();
  if (!ctx || typeof fetch !== 'function') return Promise.resolve(null);

  decodingPromise = fetch(NOTIFICATION_SOUND_PATH)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('HTTP error'))))
    .then((arr) => ctx.decodeAudioData(arr))
    .then((buf) => {
      decodedBuffer = buf;
      return buf;
    })
    .catch(() => null)
    .finally(() => {
      decodingPromise = null;
    });

  return decodingPromise;
}

function getAudioInstance(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio(NOTIFICATION_SOUND_PATH);
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

export function isNotificationAudioUnlocked(): boolean {
  return audioUnlocked;
}

/**
 * Membuka izin autoplay audio browser secara senyap pada interaksi pengguna yang sah
 * (click/touchend/keydown) serta menyiapkan Web Audio buffer untuk kontrol volume independen.
 */
export async function primeNotificationAudio(): Promise<boolean> {
  if (audioUnlocked) return true;

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      void preloadDecodedBuffer();
      if (ctx.state === 'running') {
        audioUnlocked = true;
        return true;
      }
    } catch {
      // Lanjutkan ke fallback HTMLAudioElement di bawah
    }
  }

  const audio = getAudioInstance();
  if (!audio) return false;

  try {
    audio.muted = true;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      await playPromise;
    }
    audio.pause();
    audio.currentTime = 0;
    audio.muted = false;
    audioUnlocked = true;
    return true;
  } catch {
    audio.muted = false;
    return false;
  }
}

function playViaWebAudio(volumePercent: number): boolean {
  const ctx = getOrCreateAudioContext();
  if (!ctx || !decodedBuffer) return false;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const source = ctx.createBufferSource();
    const gainNode = ctx.createGain();
    source.buffer = decodedBuffer;
    gainNode.gain.value = (clampSoundVolume(volumePercent) / 100) * MAX_WEB_AUDIO_GAIN;
    source.connect(gainNode);
    gainNode.connect(ctx.destination);
    source.start(0);
    audioUnlocked = true;
    return true;
  } catch {
    return false;
  }
}

/** Memutar suara notifikasi MP3 sesuai volume aplikasi (0-100) dengan cooldown anti-burst. */
export function playNotificationSound(
  nowMs: number = Date.now(),
  volumeOverride?: number,
): boolean {
  const effectiveVolume = clampSoundVolume(
    volumeOverride !== undefined ? volumeOverride : currentVolumePercent,
  );
  if (effectiveVolume <= 0) return false;
  if (nowMs - lastPlayedAtMs < SOUND_COOLDOWN_MS) return false;

  const previousPlayedAt = lastPlayedAtMs;
  lastPlayedAtMs = nowMs;

  if (playViaWebAudio(effectiveVolume)) {
    return true;
  }

  // Mulai decode buffer untuk pemutaran berikutnya jika AudioContext tersedia
  void preloadDecodedBuffer();

  const audio = getAudioInstance();
  if (!audio) {
    lastPlayedAtMs = previousPlayedAt;
    return false;
  }

  try {
    audio.muted = false;
    audio.volume = effectiveVolume / 100;
    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      void playPromise.then(
        () => {
          audioUnlocked = true;
        },
        () => {
          lastPlayedAtMs = previousPlayedAt;
        },
      );
    } else {
      audioUnlocked = true;
    }
    return true;
  } catch {
    lastPlayedAtMs = previousPlayedAt;
    return false;
  }
}

/** Memutar pratinjau suara notifikasi langsung saat pengguna menekan tombol Tes Suara. */
export function testNotificationSound(volumeOverride?: number): boolean {
  lastPlayedAtMs = 0;
  return playNotificationSound(Date.now(), volumeOverride);
}

/** Reset state internal (khusus kebutuhan unit test). */
export function __resetSoundStateForTests(): void {
  sharedAudio = null;
  sharedCtx = null;
  decodedBuffer = null;
  decodingPromise = null;
  audioUnlocked = false;
  lastPlayedAtMs = 0;
  currentVolumePercent = 100;
}

export const playNewOrderChime = playNotificationSound;
