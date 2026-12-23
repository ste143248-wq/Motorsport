import { ReactNode } from 'react';
import { ArrowLeft, LucideIcon, X } from 'lucide-react';
import { formatMoney } from '../utils/careerEngine';

interface FullscreenSectionShellProps {
  title: string;
  icon: LucideIcon;
  budget: number;
  backgroundImage?: string;
  headerLeftExtra?: ReactNode;
  headerRightExtra?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  onClose: () => void;
  children: ReactNode;
}

export default function FullscreenSectionShell({
  title,
  icon: Icon,
  budget,
  backgroundImage,
  headerLeftExtra,
  headerRightExtra,
  onBack,
  backLabel = 'Indietro',
  onClose,
  children,
}: FullscreenSectionShellProps) {
  return (
    <div className="fixed inset-0 z-50 w-screen h-screen bg-[#0c0f14] text-zinc-100 flex flex-col overflow-hidden">
      {backgroundImage && (
        <>
          <img
            src={backgroundImage}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
          />
          <div className="absolute inset-0 bg-[#0c0f14]/70 pointer-events-none" />
        </>
      )}

      {/* Unified Compact Fullscreen Top Header (h-9 px-2.5 border-b border-white/10) */}
      <header className="relative z-10 h-9 max-h-[36px] px-2.5 border-b border-white/10 bg-zinc-950/95 flex items-center justify-between gap-2 shrink-0 select-none">
        {/* Left: Icon + Section Title + Inline Sub-Tabs */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {onBack && (
            <button
              onClick={onBack}
              className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backLabel}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            <Icon className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <h1 className="font-display text-xs sm:text-sm font-bold text-white leading-none whitespace-nowrap">
              {title}
            </h1>
          </div>

          {headerLeftExtra && (
            <div className="flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar">
              {headerLeftExtra}
            </div>
          )}
        </div>

        {/* Center/Right: Optional Context + Emerald Balance + Prominent Red Close Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          {headerRightExtra && (
            <div className="hidden md:flex items-center gap-2 text-xs">{headerRightExtra}</div>
          )}

          <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 rounded-md px-2 py-0.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider hidden sm:inline">
              Saldo
            </span>
            <span
              className={`text-xs font-bold font-mono-tabular ${
                budget >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(budget)}
            </span>
          </div>

          <button
            onClick={onClose}
            title="Chiudi e torna alla Home"
            aria-label="Chiudi"
            className="w-6 h-6 rounded-md bg-rose-600 hover:bg-rose-500 border border-rose-400/50 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0 shadow-sm"
          >
            <X className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </header>

      {/* Fullscreen Section Body */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
    </div>
  );
}
