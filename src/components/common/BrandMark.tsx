import React from 'react';
import {
  Baby,
  Coffee,
  Cookie,
  CupSoda,
  Droplets,
  Flame,
  Gamepad2,
  HeartPulse,
  Home,
  Layers,
  Package,
  PackageX,
  PenTool,
  ShoppingBag,
  Smile,
  Sparkles,
  Utensils,
  Wheat,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { ToastMessage } from '../../context/SpiritGoContext';

export function BrandMark({ compact = false, subtitle }: { compact?: boolean; subtitle?: string }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember-orange text-paper-white"
        aria-hidden="true"
      >
        <ShoppingBag className="h-4 w-4 stroke-[1.75]" />
      </div>
      <div className="leading-tight">
        <div className="flex items-baseline gap-1 font-semibold tracking-tight text-graphite">
          <span className={compact ? 'text-[17px]' : 'text-[19px]'}>Spirit</span>
          <span
            className={compact ? 'text-[17px] text-ember-orange' : 'text-[19px] text-ember-orange'}
          >
            Go
          </span>
        </div>
        {subtitle && <p className="text-xs font-medium text-[#737373]">{subtitle}</p>}
      </div>
    </div>
  );
}

export function TwoToneHeading({
  accent,
  rest,
  accentTone = 'green',
  as = 'h1',
  className = '',
}: {
  accent: string;
  rest: string;
  accentTone?: 'green' | 'orange';
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
}) {
  const Tag = as;
  const accentClass = accentTone === 'green' ? 'text-verdant-green' : 'text-ember-orange';
  return (
    <Tag className={`font-semibold leading-[1.2] tracking-tight text-graphite ${className}`}>
      <span className={accentClass}>{accent}</span> <span>{rest}</span>
    </Tag>
  );
}

export function CategoryIcon({
  name,
  className = 'h-5 w-5',
  style,
}: {
  name: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const map: Record<
    string,
    React.ComponentType<{ className?: string; style?: React.CSSProperties }>
  > = {
    Baby,
    Coffee,
    Cookie,
    CupSoda,
    Droplets,
    Flame,
    Gamepad2,
    HeartPulse,
    Home,
    Layers,
    Package,
    PackageX,
    PenTool,
    Smile,
    Sparkles,
    Utensils,
    Wheat,
  };
  const Icon = map[name] ?? Package;
  return <Icon className={className} style={style} />;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-20 right-4 z-50 flex max-w-sm flex-col gap-2 md:bottom-6"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const style =
          t.type === 'success'
            ? 'border-[#b7ebc8] bg-paper-white text-graphite'
            : t.type === 'error'
              ? 'border-[#ffc6ce] bg-paper-white text-graphite'
              : 'border-hairline bg-paper-white text-graphite';
        const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        const iconColor =
          t.type === 'success'
            ? 'text-verdant-green'
            : t.type === 'error'
              ? 'text-alert-red'
              : 'text-ember-orange';
        return (
          <div
            key={t.id}
            role="status"
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium spirit-toast-in ${style}`}
          >
            <Icon className={`h-5 w-5 shrink-0 ${iconColor}`} />
            <span className="flex-1">{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-fog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
