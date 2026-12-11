import {useState} from 'react';

export const RMC_LOGO_URL = '/assets/aistudio/Logo_Baru_RMC_dbc3102d.png';
export const RMC_EMBLEM_URL = '/assets/aistudio/IMG_0822_f4efd15c.PNG';
export const RMC_SIGNATURE_URL =
  '/assets/aistudio/Tanda_tangan_Alfi-PNG_23702339.png';
export const RMC_SECRETARY_SIGNATURE_URL =
  '/assets/aistudio/ttd_intan_9327aa62.png';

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
      alt="Tanda Tangan Muhammad Alfi Maulana - Ketua RMC"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none mix-blend-multiply ${className}`}
    />
  );
}

export function SecretarySignature({
  className = 'h-20 w-auto max-w-[210px]',
}: {
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span className="inline-flex h-16 items-center text-xs font-semibold italic text-[#064e2b]">
        TTD Intan Akmala Beauty
      </span>
    );
  }

  return (
    <img
      src={RMC_SECRETARY_SIGNATURE_URL}
      alt="Tanda Tangan Intan Akmala Beauty - Sekretaris RMC"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none mix-blend-multiply ${className}`}
    />
  );
}

export function RmcStamp({className = ''}: {className?: string}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none inline-flex items-center justify-center rounded-full border-2 border-[#00823b]/60 p-[3px] -rotate-12 opacity-45 mix-blend-multiply ${className}`}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-[#00823b]/45 p-2 bg-[#009846]/[0.03]">
        {imgFailed ? (
          <span className="text-[11px] font-extrabold tracking-widest text-[#00823b]">
            RMC
          </span>
        ) : (
          <img
            src={RMC_EMBLEM_URL}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain saturate-90 contrast-110"
          />
        )}
      </div>
    </div>
  );
}

