import {useState} from 'react';

export const RMC_LOGO_URL = '/assets/aistudio/Logo_Baru_RMC_dbc3102d.png';
export const RMC_SIGNATURE_URL =
  '/assets/aistudio/Tanda_tangan_Alfi-PNG_23702339.png';

export function RmcLogo({
  className = 'h-10 w-auto',
  onDark = false,
}: {
  className?: string;
  onDark?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span
        className={`inline-flex items-center font-bold tracking-wider font-display ${
          onDark ? 'text-emerald-400' : 'text-[#009846]'
        } ${className}`}
      >
        RMC
      </span>
    );
  }

  return (
    <img
      src={RMC_LOGO_URL}
      alt="Administrasi RMC — Roblox Muslim Community"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none ${
        onDark ? 'brightness-125 contrast-110' : ''
      } ${className}`}
    />
  );
}

export const SqsLogo = RmcLogo;

export function DirectorSignature({
  className = 'h-20 w-auto max-w-[230px]',
}: {
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span className="inline-flex h-16 items-center text-xs font-semibold italic text-[#064e2b]">
        TTD Muhammad Alfi Maulana
      </span>
    );
  }

  return (
    <img
      src={RMC_SIGNATURE_URL}
      alt="Tanda Tangan Muhammad Alfi Maulana - Administrasi RMC"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}
