import {useState} from 'react';

export const SQS_LOGO_URL = '/assets/aistudio/SQS-logo-transparent_f2f1502e.png';
export const SQS_SIGNATURE_URL =
  '/assets/aistudio/Gold_SQS_Signature_Logo_ff6b8dc4.png';

export function SqsLogo({className = 'h-10 w-auto'}: {className?: string}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span
        className={`inline-flex items-center font-bold tracking-wider text-[#c59a45] font-display ${className}`}
      >
        SQS
      </span>
    );
  }

  return (
    <img
      src={SQS_LOGO_URL}
      alt="SQS - Saudagar Quantum System"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}

export function DirectorSignature({
  className = 'h-20 w-auto max-w-[230px]',
}: {
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span className="inline-flex h-16 items-center text-xs font-semibold italic text-[#17324d]">
        TTD Direktur Utama
      </span>
    );
  }

  return (
    <img
      src={SQS_SIGNATURE_URL}
      alt="Tanda Tangan Direktur Utama - PT Saudagar Sukses Travelindo"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}
