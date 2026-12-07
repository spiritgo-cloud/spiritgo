import React from 'react';
import { Phone } from 'lucide-react';
import { formatAuto62PhoneInput } from '../../utils/formatters';

interface WaPhoneInputProps {
  id: string;
  value: string;
  onChange: (nextValue: string) => void;
  required?: boolean;
  disabled?: boolean;
  lockPrefix62?: boolean;
  autoPrefixOnFocus?: boolean;
  allowPaste?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * Input nomor WhatsApp Indonesia dengan normalisasi otomatis awalan `62`
 * (menjaga nilai penuh `628...`, memangkas `0` / `+62` ganda saat mengetik atau paste,
 * serta melindungi awalan `62` ketika `lockPrefix62` aktif).
 */
export function WaPhoneInput({
  id,
  value,
  onChange,
  required,
  disabled,
  lockPrefix62 = false,
  autoPrefixOnFocus = false,
  allowPaste = true,
  placeholder = '6281234567890',
  className = 'min-h-[44px] w-full rounded-lg border border-transparent bg-fog px-4 text-sm text-graphite tabular-nums transition-colors focus:border-ember-orange focus:bg-paper-white focus:outline-none disabled:opacity-60',
}: WaPhoneInputProps) {
  function handleFocus() {
    if (!disabled && autoPrefixOnFocus && !value.trim()) {
      onChange('62');
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!lockPrefix62 || !value.startsWith('62')) return;
    const start = e.currentTarget.selectionStart ?? 0;
    const end = e.currentTarget.selectionEnd ?? 0;
    if (start === end) {
      if (e.key === 'Backspace' && start <= 2) {
        e.preventDefault();
      } else if (e.key === 'Delete' && start < 2) {
        e.preventDefault();
      }
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    if (lockPrefix62 && value === '62' && raw === '6') {
      onChange('62');
      return;
    }
    onChange(formatAuto62PhoneInput(raw, value));
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    if (!allowPaste) {
      e.preventDefault();
    }
  }

  return (
    <div className="relative">
      <Phone
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]"
      />
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="tel-national"
        required={required}
        disabled={disabled}
        value={value}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onChange={handleChange}
        onPaste={handlePaste}
        placeholder={placeholder}
        className={`${className} pl-10 pr-24`}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-hairline bg-paper-white px-2 py-0.5 text-xs font-semibold text-[#595959] tabular-nums"
      >
        Auto 62
      </span>
    </div>
  );
}
