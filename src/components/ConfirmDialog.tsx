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
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 ${
                request.variant === 'danger'
                  ? 'text-red-600'
                  : 'text-[#009846]'
              }`}
            />
            <h3 className="text-base font-bold text-slate-900 font-display">
              {request.title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          {request.description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void request.onConfirm()}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 ${
              request.variant === 'danger'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-[#064e2b] hover:bg-[#00823b]'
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
