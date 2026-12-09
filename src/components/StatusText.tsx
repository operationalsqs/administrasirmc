import type {PaymentStatus, UserStatus} from '../types/sqs.ts';

export function PaymentStatusLabel({status}: {status: PaymentStatus}) {
  if (status === 'Lunas') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#00823b]/25 border border-[#009846]/45 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
        Lunas
      </span>
    );
  }
  if (status === 'Dibayar Sebagian') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 whitespace-nowrap">
        Dibayar Sebagian
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 whitespace-nowrap">
      Belum Dibayar
    </span>
  );
}

export function UserStatusLabel({status}: {status: UserStatus}) {
  if (status === 'Aktif') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#00823b]/25 border border-[#009846]/45 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
        Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 whitespace-nowrap">
      Nonaktif
    </span>
  );
}
