// Pemutar suara notifikasi resmi SpiritGo menggunakan aset MP3 di public/sounds/notification.mp3

export const NOTIFICATION_SOUND_PATH = '/sounds/notification.mp3';
const SOUND_COOLDOWN_MS = 1200;

let sharedAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let lastPlayedAtMs = 0;

function getAudioInstance(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio(NOTIFICATION_SOUND_PATH);
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

/**
 * Membuka izin autoplay audio browser secara senyap pada interaksi pengguna pertama
 * agar event Supabase Realtime berikutnya tetap dapat membunyikan MP3 notifikasi.
 */
export function primeNotificationAudio(): void {
  if (audioUnlocked) return;
  const audio = getAudioInstance();
  if (!audio) return;

  try {
    audio.muted = true;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      void playPromise
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
          audioUnlocked = true;
        })
        .catch(() => {
          audio.muted = false;
        });
    } else {
      audio.pause();
      audio.currentTime = 0;
      audio.muted = false;
      audioUnlocked = true;
    }
  } catch {
    audio.muted = false;
  }
}

/** Memutar suara notifikasi MP3 dengan cooldown singkat agar tidak bunyi ganda saat Realtime burst. */
export function playNotificationSound(nowMs: number = Date.now()): boolean {
  if (nowMs - lastPlayedAtMs < SOUND_COOLDOWN_MS) return false;
  const audio = getAudioInstance();
  if (!audio) return false;

  lastPlayedAtMs = nowMs;
  audioUnlocked = true;
  try {
    audio.muted = false;
    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      void playPromise.catch(() => {
        // Abaikan bila browser memblokir autoplay sebelum interaksi
      });
    }
    return true;
  } catch {
    return false;
  }
}

/** Reset state internal (khusus kebutuhan unit test). */
export function __resetSoundStateForTests(): void {
  sharedAudio = null;
  audioUnlocked = false;
  lastPlayedAtMs = 0;
}

export const playNewOrderChime = playNotificationSound;
