import { Play, Volume2, VolumeX } from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { testNotificationSound } from '../../utils/sound';

export function NotificationVolumeControl({
  title = 'Volume Suara Notifikasi',
  subtitle,
  surface = 'fog',
}: {
  title?: string;
  subtitle: string;
  surface?: 'fog' | 'white';
}) {
  const { soundEnabled, setSoundEnabled, soundVolume, setSoundVolume, notify } = useSpiritGo();
  const isMuted = !soundEnabled || soundVolume <= 0;
  const effectiveVolume = isMuted ? 0 : soundVolume;

  function handleTestSound() {
    const previewVol = soundVolume > 0 ? soundVolume : 100;
    if (!soundEnabled || soundVolume <= 0) {
      setSoundVolume(previewVol);
    }
    const ok = testNotificationSound(previewVol);
    if (!ok) {
      notify('info', 'Browser sedang memblokir pemutaran suara di perangkat ini.');
    }
  }

  return (
    <section
      className={`space-y-4 rounded-spirit p-6 ${
        surface === 'white' ? 'border border-hairline bg-paper-white' : 'bg-fog'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {isMuted ? (
            <VolumeX className="mt-0.5 h-5 w-5 shrink-0 text-[#737373]" />
          ) : (
            <Volume2 className="mt-0.5 h-5 w-5 shrink-0 text-ember-orange" />
          )}
          <div>
            <h2 className="text-base font-bold text-graphite">{title}</h2>
            <p className="mt-0.5 text-xs text-[#595959]">{subtitle}</p>
          </div>
        </div>

        <span
          className={`rounded-spirit px-3 py-1 text-xs font-extrabold tabular-nums ${
            isMuted
              ? 'bg-paper-white text-[#737373] border border-hairline'
              : 'bg-[#eaf9ef] text-verdant-green'
          }`}
        >
          {isMuted ? 'Bisu (0%)' : `${soundVolume}%`}
        </span>
      </div>

      <div className="space-y-2 rounded-[18px] border border-hairline bg-paper-white p-4">
        <div className="flex items-center justify-between text-xs font-semibold text-[#595959]">
          <label htmlFor="spiritgo-notif-volume">Tingkat Volume Aplikasi</label>
          <span className="tabular-nums font-bold text-graphite">{effectiveVolume}%</span>
        </div>
        <input
          id="spiritgo-notif-volume"
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label="Volume suara notifikasi"
          value={effectiveVolume}
          onChange={(e) => setSoundVolume(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-ember-orange"
        />
        <p className="text-[11px] leading-relaxed text-[#737373]">
          Pengaturan ini tersimpan mandiri per perangkat melalui pemrosesan audio aplikasi, terlepas
          dari sinkronisasi slider volume aplikasi lain (selama speaker perangkat tidak dimatikan total).
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSoundEnabled(isMuted)}
          className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-spirit px-4 py-2 text-xs font-bold ${
            isMuted
              ? 'bg-[#eaf9ef] text-verdant-green hover:bg-[#daf4e3]'
              : 'border border-hairline bg-paper-white text-[#595959] hover:text-graphite'
          }`}
        >
          {isMuted ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          <span>{isMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}</span>
        </button>

        <button
          type="button"
          onClick={handleTestSound}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-spirit bg-graphite px-4 py-2 text-xs font-bold text-paper-white hover:bg-charcoal"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Tes Suara</span>
        </button>
      </div>
    </section>
  );
}
