import type { ReactNode } from 'react';
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps {
  id: string;
  value: string;
  onChange: (nextValue: string) => void;
  toggleLabelPrefix?: string;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
  disabled?: boolean;
  startIcon?: ReactNode;
  className?: string;
}

/** Input password/PIN bersama dengan tombol ikon mata (tampilkan / sembunyikan). */
export function PasswordInput({
  id,
  value,
  onChange,
  toggleLabelPrefix = 'password',
  placeholder,
  required,
  minLength,
  autoComplete,
  disabled,
  startIcon,
  className,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const resolvedClassName =
    className ??
    `min-h-[44px] w-full rounded-lg border border-transparent bg-fog ${
      startIcon ? 'pl-10 pr-12' : 'px-4 pr-12'
    } py-2.5 text-sm text-graphite transition-colors focus:border-ember-orange focus:bg-paper-white`;

  return (
    <div className="relative">
      {startIcon && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center text-[#737373]"
        >
          {startIcon}
        </span>
      )}
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={resolvedClassName}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? `Sembunyikan ${toggleLabelPrefix}` : `Tampilkan ${toggleLabelPrefix}`}
        className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[#595959] transition-colors hover:bg-paper-white disabled:pointer-events-none disabled:opacity-40"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
