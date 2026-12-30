import {AlertTriangle, X} from 'lucide-react';

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDialogProps {
  request: ConfirmRequest | null;
  busy?: boolean;
  onCancel: () => void;
}

export function ConfirmDialog({
  request,
  busy = false,
  onCancel,
}: ConfirmDialogProps) {
  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#e2e5eb] bg-white p-6 shadow-[0_24px_60px_rgba(17,18,20,0.18)] text-[#111214]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                request.variant === 'danger'
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-[#111214] text-[#CCFF00]'
              }`}
            >
              <AlertTriangle className="h-4.5 w-4.5" />
            </span>
            <h3 className="text-base font-bold text-[#111214] font-display">
              {request.title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-[#7b8290] hover:text-[#111214] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-[#5a606d] leading-relaxed">
          {request.description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] px-4 py-2 text-xs font-semibold text-[#3b4049] hover:bg-[#ebedf2] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void request.onConfirm()}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
              request.variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-[#CCFF00] hover:bg-[#b8eb00] text-[#111214]'
            }`}
          >
            {busy
              ? 'Menyimpan...'
              : request.confirmLabel ?? 'Konfirmasi & Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}
