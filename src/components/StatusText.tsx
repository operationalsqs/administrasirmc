import type {PaymentStatus, UserStatus} from '../types/sqs.ts';

export function PaymentStatusLabel({status}: {status: PaymentStatus}) {
  if (status === 'Lunas') {
    return (
      <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
        Lunas
      </span>
    );
  }
  if (status === 'Dibayar Sebagian') {
    return (
      <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
        Dibayar Sebagian
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-red-700 whitespace-nowrap">
      Belum Dibayar (Tagihan)
    </span>
  );
}

export function UserStatusLabel({status}: {status: UserStatus}) {
  if (status === 'Aktif') {
    return (
      <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
        Aktif
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-red-700 whitespace-nowrap">
      Nonaktif
    </span>
  );
}
