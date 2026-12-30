import {useRef, type ChangeEvent} from 'react';

interface RupiahInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  align?: 'left' | 'right';
  className?: string;
  inputClassName?: string;
  showPrefix?: boolean;
  ariaLabel?: string;
}

function formatThousandsId(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '';
  return Math.round(num).toLocaleString('id-ID');
}

export function RupiahInput({
  value,
  onChange,
  min = 0,
  max,
  required = false,
  disabled = false,
  placeholder = '0',
  align = 'right',
  className = '',
  inputClassName = '',
  showPrefix = true,
  ariaLabel,
}: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const displayValue = safeValue > 0 ? formatThousandsId(safeValue) : '';
  void min;

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;

    const digitsOnly = raw.replace(/\D/g, '');
    let parsed = digitsOnly ? Number(digitsOnly) : 0;
    if (!Number.isFinite(parsed)) parsed = 0;
    if (typeof max === 'number' && Number.isFinite(max)) {
      parsed = Math.min(Math.max(0, Math.round(max)), parsed);
    }

    onChange(parsed);

    const formatted = parsed > 0 ? formatThousandsId(parsed) : '';
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      let seenDigits = 0;
      let nextCaret = formatted.length;
      for (let i = 0; i < formatted.length; i++) {
        if (/\d/.test(formatted[i])) {
          seenDigits++;
        }
        if (seenDigits >= digitsBeforeCaret) {
          nextCaret = digitsBeforeCaret === 0 ? 0 : i + 1;
          break;
        }
      }
      if (digitsBeforeCaret === 0) nextCaret = 0;
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // ignore selection errors
      }
    });
  }

  return (
    <div
      className={`flex items-center rounded-xl border border-[#dce0e6] bg-white focus-within:border-[#111214] focus-within:ring-2 focus-within:ring-[#CCFF00]/55 transition-all ${
        disabled ? 'opacity-60 bg-[#f4f5f8]' : ''
      } ${className}`}
    >
      {showPrefix && (
        <span className="pl-2.5 pr-1 text-[11px] font-semibold text-[#7b8290] select-none shrink-0">
          Rp
        </span>
      )}
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        value={displayValue}
        placeholder={placeholder}
        onChange={handleChange}
        className={`w-full bg-transparent py-2 pr-2.5 ${
          showPrefix ? 'pl-1' : 'pl-2.5'
        } text-xs font-mono tabular-nums text-[#111214] placeholder:text-[#868d9b] focus:outline-none ${
          align === 'right' ? 'text-right' : 'text-left'
        } ${inputClassName}`}
      />
    </div>
  );
}
