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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#14201a] p-6 shadow-2xl text-slate-100">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 ${
                request.variant === 'danger'
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            />
            <h3 className="text-base font-bold text-white font-display">
              {request.title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-300 leading-relaxed">
          {request.description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void request.onConfirm()}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 ${
              request.variant === 'danger'
                ? 'bg-rose-700 hover:bg-rose-600'
                : 'bg-[#00823b] hover:bg-[#009846]'
            }`}
          >
            {busy
              ? 'Menyimpan ke Google Sheets...'
              : request.confirmLabel ?? 'Konfirmasi & Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}
