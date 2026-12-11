import {useState} from 'react';
import {AlertTriangle, Check, Copy, Printer, Stamp, X} from 'lucide-react';
import {
  RMC_KETUA_NAME,
  RMC_KETUA_TITLE,
  RMC_SEKRETARIS_NAME,
  RMC_SEKRETARIS_TITLE,
  type LetterRichRun,
  type RenderedOfficialLetter,
} from '../lib/letterTemplates.ts';
import {RMC_COMPANY} from '../types/sqs.ts';
import {
  DirectorSignature,
  RmcLogo,
  RmcStamp,
  SecretarySignature,
} from './BrandMark.tsx';

function renderRuns(
  runs: LetterRichRun[],
  highlightPlaceholders: boolean
) {
  return runs.map((run, idx) => {
    const parts = run.text.split('\n');
    const content = parts.map((part, pIdx) => (
      <span key={pIdx}>
        {pIdx > 0 && <br />}
        {part}
      </span>
    ));

    if (run.isPlaceholder && highlightPlaceholders) {
      return (
        <span
          key={idx}
          className="rounded bg-amber-100 px-1 py-0.5 font-medium text-amber-900 print:bg-transparent print:px-0 print:text-slate-900"
        >
          {content}
        </span>
      );
    }

    return (
      <span
        key={idx}
        className={`${run.bold ? 'font-bold' : ''} ${run.italic ? 'italic' : ''} ${
          run.underline ? 'underline' : ''
        }`}
      >
        {content}
      </span>
    );
  });
}

export function OfficialLetterPaper({
  rendered,
  includeStamp = true,
  highlightPlaceholders = true,
  showTemplateMeta = false,
  compact = false,
}: {
  rendered: RenderedOfficialLetter;
  includeStamp?: boolean;
  highlightPlaceholders?: boolean;
  showTemplateMeta?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={`bg-white text-[#1b2420] font-sans ${
        compact
          ? 'p-5 text-[11.5px] leading-relaxed'
          : 'p-8 sm:p-12 print:p-0 text-[13px] print:text-[12pt] leading-relaxed print:leading-[1.48]'
      }`}
    >
      {/* Official RMC Letterhead matching Quotation Kop Surat */}
      <header
        className={`flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 sm:gap-4 ${
          compact
            ? 'pb-3 border-b-[3px] border-[#009846]'
            : 'pb-4 print:pb-3 border-b-4 border-[#009846]'
        }`}
      >
        <RmcLogo
          className={
            compact
              ? 'h-10 w-auto max-w-[180px] shrink-0'
              : 'h-14 sm:h-16 print:h-12 w-auto max-w-[260px] shrink-0'
          }
        />
        <div
          className={`sm:text-right print:text-right ${
            compact ? 'max-w-[260px]' : 'max-w-sm'
          }`}
        >
          <div
            className={`font-bold text-[#064e2b] tracking-tight font-display ${
              compact ? 'text-xs' : 'text-lg'
            }`}
          >
            {RMC_COMPANY.COMPANY}
          </div>
          <div
            className={`text-slate-600 mt-0.5 ${
              compact ? 'text-[10px] leading-snug' : 'text-xs mt-1'
            }`}
          >
            {rendered.headerAddress}
          </div>
          <div
            className={`text-slate-600 ${
              compact ? 'text-[10px]' : 'text-xs'
            }`}
          >
            {rendered.headerContact}
          </div>
        </div>
      </header>

      {/* Template reference label (screen preview only by default) */}
      {showTemplateMeta && (
        <div className="no-print mt-2.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
          {rendered.template.code}
        </div>
      )}

      {/* Meta table (Nomor / Lampiran / Perihal / Tentang / Kepada) */}
      <div className={`${compact ? 'mt-3.5' : 'mt-5 print:mt-4'} space-y-1`}>
        {rendered.metaRows.map((m) => (
          <div key={m.label} className="grid grid-cols-12 items-start gap-2">
            <div className="col-span-3 sm:col-span-2 font-medium text-slate-800">
              {m.label}
            </div>
            <div className="col-span-9 sm:col-span-10 flex items-start gap-1.5">
              <span className="font-medium shrink-0">:</span>
              <div className="min-w-0 break-words">
                {renderRuns(m.runs, highlightPlaceholders)}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Centered Underlined Document Title */}
      <div className={`text-center ${compact ? 'my-4' : 'my-6 print:my-5'}`}>
        <h2
          className={`font-bold uppercase underline underline-offset-4 tracking-wide text-slate-900 font-display ${
            compact ? 'text-xs' : 'text-sm sm:text-base print:text-[12pt]'
          }`}
        >
          {rendered.title}
        </h2>
        {rendered.subtitleLines.length > 0 && (
          <div className="mt-3 space-y-1 text-left font-semibold text-slate-900">
            {rendered.subtitleLines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
      </div>

      {/* Document Body */}
      <div className="space-y-3 text-justify">
        {rendered.blocks.map((block, idx) => {
          if (block.type === 'paragraph') {
            return (
              <p key={idx} className="text-slate-900">
                {renderRuns(block.runs, highlightPlaceholders)}
              </p>
            );
          }

          if (block.type === 'centerHeading') {
            return (
              <div
                key={idx}
                className={`text-center py-1 text-slate-900 ${
                  block.bold ? 'font-bold' : ''
                } ${block.underline ? 'underline' : ''}`}
              >
                {block.text}
              </div>
            );
          }

          if (block.type === 'keyValue') {
            return (
              <div key={idx} className="space-y-1 pl-1 sm:pl-2">
                {block.rows.map((row, rIdx) => (
                  <div
                    key={rIdx}
                    className="grid grid-cols-12 items-start gap-2 text-left"
                  >
                    <div className="col-span-4 sm:col-span-3 text-slate-800">
                      {row.label}
                    </div>
                    <div className="col-span-8 sm:col-span-9 flex items-start gap-1.5">
                      <span className="shrink-0">:</span>
                      <div className="min-w-0 break-words">
                        {renderRuns(row.runs, highlightPlaceholders)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          }

          if (block.type === 'numberedList') {
            return (
              <div key={idx} className="space-y-1.5 pl-2 sm:pl-4">
                {block.items.map((item, iIdx) => (
                  <div key={iIdx} className="flex items-start gap-2">
                    <span className="shrink-0 font-medium min-w-[18px]">
                      {item.numberLabel}
                    </span>
                    <div className="min-w-0">
                      {renderRuns(item.runs, highlightPlaceholders)}
                    </div>
                  </div>
                ))}
              </div>
            );
          }

          if (block.type === 'skDecisionBlock') {
            return (
              <div key={idx} className="space-y-1.5">
                <div className="font-medium text-slate-900">{block.label}</div>
                <div className="space-y-1 pl-3 sm:pl-5">
                  {block.rows.map((r, rIdx) => (
                    <div key={rIdx} className="flex items-start gap-2">
                      <span className="shrink-0 min-w-[18px]">{r.prefix}</span>
                      <div className="min-w-0">
                        {renderRuns(r.runs, highlightPlaceholders)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          if (block.type === 'skArticle') {
            return (
              <div key={idx} className="grid grid-cols-12 items-start gap-2">
                <div className="col-span-3 sm:col-span-2 font-semibold text-slate-900">
                  {block.label}
                </div>
                <div className="col-span-9 sm:col-span-10 min-w-0">
                  {renderRuns(block.runs, highlightPlaceholders)}
                </div>
              </div>
            );
          }

          return null;
        })}
      </div>

      {/* Issuance + Signatory Block */}
      <div
        className={`print-avoid-break ${
          compact ? 'mt-6' : 'mt-8 print:mt-7'
        } text-slate-900`}
      >
        {rendered.template.hasIssuanceLine && (
          <div className="flex justify-end mb-4">
            <div className={rendered.signerMode === 'both' ? 'w-full sm:w-1/2 text-center' : 'w-64 sm:w-72 text-center'}>
              <div>
                {rendered.template.issuanceVerb ?? 'Ditetapkan di:'}{' '}
                <span
                  className={
                    rendered.issuancePlace.startsWith('[') && highlightPlaceholders
                      ? 'rounded bg-amber-100 px-1 font-medium text-amber-900 print:bg-transparent'
                      : ''
                  }
                >
                  {rendered.issuancePlace}
                </span>
              </div>
              <div>
                Pada tanggal:{' '}
                <span
                  className={
                    rendered.issuanceDate.startsWith('[') && highlightPlaceholders
                      ? 'rounded bg-amber-100 px-1 font-medium text-amber-900 print:bg-transparent'
                      : ''
                  }
                >
                  {rendered.issuanceDate}
                </span>
              </div>
            </div>
          </div>
        )}

        {rendered.signerMode === 'both' ? (
          <div className="grid grid-cols-2 gap-4 items-end text-center">
            {/* Ketua */}
            <div>
              <div>Ketua,</div>
              <div className="font-semibold tracking-wide">
                ROBLOX MUSLIM COMMUNITY
              </div>
              <div
                className={`relative flex items-center justify-center ${
                  compact ? 'my-1 min-h-[56px]' : 'my-2 min-h-[76px]'
                }`}
              >
                {includeStamp && (
                  <RmcStamp
                    className={`absolute ${
                      compact
                        ? 'left-4 scale-75'
                        : 'left-6 sm:left-12'
                    } top-1/2 -translate-y-1/2`}
                  />
                )}
                <DirectorSignature
                  className={`relative z-10 w-auto ${
                    compact ? 'h-14 max-w-[150px]' : 'h-[72px] max-w-[210px]'
                  }`}
                />
              </div>
              <div className="font-bold">{RMC_KETUA_NAME}</div>
              <div>{RMC_KETUA_TITLE}</div>
            </div>

            {/* Sekretaris */}
            <div>
              <div>Sekretaris,</div>
              <div className="font-semibold tracking-wide">
                ROBLOX MUSLIM COMMUNITY
              </div>
              <div
                className={`relative flex items-center justify-center ${
                  compact ? 'my-1 min-h-[56px]' : 'my-2 min-h-[76px]'
                }`}
              >
                <SecretarySignature
                  className={`relative z-10 w-auto ${
                    compact ? 'h-14 max-w-[140px]' : 'h-[72px] max-w-[190px]'
                  }`}
                />
              </div>
              <div className="font-bold">{RMC_SEKRETARIS_NAME}</div>
              <div>{RMC_SEKRETARIS_TITLE}</div>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <div className="w-64 sm:w-72 text-center">
              <div className="font-semibold tracking-wide">
                ROBLOX MUSLIM COMMUNITY
              </div>
              <div
                className={`relative flex items-center justify-center ${
                  compact ? 'my-1 min-h-[56px]' : 'my-2 min-h-[76px]'
                }`}
              >
                {includeStamp && (
                  <RmcStamp
                    className={`absolute ${
                      compact ? 'left-4 scale-75' : 'left-7'
                    } top-1/2 -translate-y-1/2`}
                  />
                )}
                {rendered.signerMode === 'sekretaris' ? (
                  <SecretarySignature
                    className={`relative z-10 w-auto ${
                      compact ? 'h-14 max-w-[140px]' : 'h-[72px] max-w-[190px]'
                    }`}
                  />
                ) : (
                  <DirectorSignature
                    className={`relative z-10 w-auto ${
                      compact ? 'h-14 max-w-[150px]' : 'h-[72px] max-w-[210px]'
                    }`}
                  />
                )}
              </div>
              <div className="font-bold">
                {rendered.signerMode === 'sekretaris'
                  ? RMC_SEKRETARIS_NAME
                  : RMC_KETUA_NAME}
              </div>
              <div>
                {rendered.signerMode === 'sekretaris'
                  ? RMC_SEKRETARIS_TITLE
                  : RMC_KETUA_TITLE}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Helper note visible only on screen preview */}
      {showTemplateMeta && (
        <div className="no-print mt-5 pt-3 border-t border-slate-200 text-[10.5px] text-slate-500">
          <span className="font-semibold text-slate-700">Catatan pengisian:</span>{' '}
          {rendered.template.cautionNote}
        </div>
      )}
    </div>
  );
}

interface LetterPreviewModalProps {
  rendered: RenderedOfficialLetter;
  onClose: () => void;
}

export function LetterPreviewModal({rendered, onClose}: LetterPreviewModalProps) {
  const [copied, setCopied] = useState(false);
  const [withStamp, setWithStamp] = useState(rendered.includeStamp);

  async function handleCopyText() {
    try {
      await navigator.clipboard.writeText(rendered.plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau ${rendered.template.name}`}
    >
      <div className="w-full max-w-[820px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print-only-sheet">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <div className="text-sm font-bold text-slate-900">
              {rendered.template.category === 'Internal'
                ? 'Surat Internal'
                : 'Surat Eksternal'}{' '}
              · {rendered.template.name}
            </div>
            <div className="text-xs text-slate-500">
              {rendered.no || 'Nomor otomatis saat disimpan'} ·{' '}
              {rendered.signerMode === 'both'
                ? 'TTD Ketua & Sekretaris'
                : rendered.signerMode === 'sekretaris'
                  ? 'TTD Sekretaris'
                  : 'TTD Ketua'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWithStamp((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                withStamp
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Stamp className="h-3.5 w-3.5" />
              {withStamp ? 'Stempel RMC: Aktif' : 'Stempel RMC: Nonaktif'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Teks Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Teks
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#064e2b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00823b] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Cetak / Simpan PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="h-4 w-4" />
              Tutup
            </button>
          </div>
        </div>

        {/* Warning if manual required fields still unfilled */}
        {rendered.missingFields.length > 0 && (
          <div className="no-print flex items-start gap-2.5 bg-amber-50 border-b border-amber-200 px-6 py-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">
                {rendered.missingFields.length} bagian manual [ ... ] belum diisi:
              </span>{' '}
              {rendered.missingFields.map((m) => m.label).join(', ')}. Lengkapi
              di formulir sebelum mencetak surat resmi.
            </div>
          </div>
        )}

        {/* Printable Letter Paper */}
        <OfficialLetterPaper
          rendered={rendered}
          includeStamp={withStamp}
          highlightPlaceholders
          showTemplateMeta={false}
        />
      </div>
    </div>
  );
}
