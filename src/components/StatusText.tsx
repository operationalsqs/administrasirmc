import type {PaymentStatus, UserStatus} from '../types/sqs.ts';

export function PaymentStatusLabel({status}: {status: PaymentStatus}) {
  if (status === 'Lunas') {
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
        Lunas
      </span>
    );
  }
  if (status === 'Dibayar Sebagian') {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700 whitespace-nowrap">
        Dibayar Sebagian
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold text-rose-700 whitespace-nowrap">
      Belum Dibayar
    </span>
  );
}

export function UserStatusLabel({status}: {status: UserStatus}) {
  if (status === 'Aktif') {
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
        Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-semibold text-rose-700 whitespace-nowrap">
      Nonaktif
    </span>
  );
}
