export type AvatarVariant = 'DRIVER' | 'STAFF' | 'MECHANIC';

interface DriverAvatarProps {
  variant: AvatarVariant;
  name: string;
  nationality?: string;
  shortCode?: string;
  badgeNumber?: string | number;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const KNOWN_F1_NUMBERS: Record<string, string> = {
  leclerc: '16',
  hamilton: '44',
  verstappen: '1',
  lawson: '30',
  russell: '63',
  antonelli: '12',
  norris: '4',
  piastri: '81',
  alonso: '14',
  stroll: '18',
  gasly: '10',
  doohan: '7',
  albon: '23',
  sainz: '55',
  tsunoda: '22',
  hadjar: '6',
  hulkenberg: '27',
  bortoleto: '5',
  ocon: '31',
  bearman: '87',
  colapinto: '43',
  bottas: '77',
  perez: '11',
  magnussen: '20',
};

function deriveThreeLetterCode(name: string, shortCode?: string): string {
  if (shortCode && shortCode.trim().length >= 2) {
    return shortCode.trim().toUpperCase().slice(0, 3);
  }
  const cleaned = name
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return 'DRV';
  const last = cleaned[cleaned.length - 1];
  if (last.length >= 3) return last.slice(0, 3).toUpperCase();
  return (cleaned[0].slice(0, 1) + last).padEnd(3, 'X').slice(0, 3).toUpperCase();
}

function deriveBadgeTag(variant: AvatarVariant, name: string, explicit?: string | number): string {
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
    return String(explicit).toUpperCase().slice(0, 3);
  }
  if (variant === 'STAFF') {
    const low = name.toLowerCase();
    if (low.includes('fia') || low.includes('gma')) return 'FIA';
    if (low.includes('direz')) return 'DIR';
    if (low.includes('presid')) return 'CEO';
    return 'ING';
  }
  if (variant === 'MECHANIC') {
    return 'PIT';
  }
  const tokens = name.toLowerCase().split(/\s+/);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const hit = KNOWN_F1_NUMBERS[tokens[i]];
    if (hit) return hit;
  }
  const num = (hashString(name) % 97) + 2;
  return String(num);
}

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function FlagBadge({ code, compact = false }: { code?: string; compact?: boolean }) {
  const c = (code ?? '').toUpperCase().slice(0, 3);
  if (!c) return null;

  // Authentic mini SVG national flags for major F1 & international codes
  const renderFlagGraphic = () => {
    switch (c) {
      case 'ITA':
        return (
          <>
            <rect width="8" height="14" x="0" y="0" fill="#16a34a" />
            <rect width="8" height="14" x="8" y="0" fill="#f8fafc" />
            <rect width="8" height="14" x="16" y="0" fill="#dc2626" />
          </>
        );
      case 'MON':
        return (
          <>
            <rect width="24" height="7" x="0" y="0" fill="#dc2626" />
            <rect width="24" height="7" x="0" y="7" fill="#f8fafc" />
          </>
        );
      case 'FRA':
        return (
          <>
            <rect width="8" height="14" x="0" y="0" fill="#1d4ed8" />
            <rect width="8" height="14" x="8" y="0" fill="#f8fafc" />
            <rect width="8" height="14" x="16" y="0" fill="#dc2626" />
          </>
        );
      case 'NED':
        return (
          <>
            <rect width="24" height="4.7" x="0" y="0" fill="#b91c1c" />
            <rect width="24" height="4.7" x="0" y="4.7" fill="#f8fafc" />
            <rect width="24" height="4.7" x="0" y="9.4" fill="#1d4ed8" />
          </>
        );
      case 'GER':
        return (
          <>
            <rect width="24" height="4.7" x="0" y="0" fill="#18181b" />
            <rect width="24" height="4.7" x="0" y="4.7" fill="#dc2626" />
            <rect width="24" height="4.7" x="0" y="9.4" fill="#facc15" />
          </>
        );
      case 'ESP':
        return (
          <>
            <rect width="24" height="3.5" x="0" y="0" fill="#dc2626" />
            <rect width="24" height="7" x="0" y="3.5" fill="#facc15" />
            <rect width="24" height="3.5" x="0" y="10.5" fill="#dc2626" />
          </>
        );
      case 'GBR':
      case 'AUS':
      case 'NZL':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#1e3a8a" />
            <path d="M0,0 L24,14 M24,0 L0,14" stroke="#f8fafc" strokeWidth="2.5" />
            <path d="M12,0 L12,14 M0,7 L24,7" stroke="#f8fafc" strokeWidth="3.5" />
            <path d="M12,0 L12,14 M0,7 L24,7" stroke="#dc2626" strokeWidth="1.8" />
            {c === 'AUS' && <circle cx="19" cy="4" r="1.4" fill="#f8fafc" />}
            {c === 'NZL' && <circle cx="19" cy="4" r="1.4" fill="#ef4444" />}
          </>
        );
      case 'JPN':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#f8fafc" />
            <circle cx="12" cy="7" r="4" fill="#dc2626" />
          </>
        );
      case 'BRA':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#15803d" />
            <polygon points="12,2 21,7 12,12 3,7" fill="#facc15" />
            <circle cx="12" cy="7" r="2.7" fill="#1e3a8a" />
          </>
        );
      case 'CAN':
        return (
          <>
            <rect width="6" height="14" x="0" y="0" fill="#dc2626" />
            <rect width="12" height="14" x="6" y="0" fill="#f8fafc" />
            <rect width="6" height="14" x="18" y="0" fill="#dc2626" />
            <circle cx="12" cy="7" r="2.6" fill="#dc2626" />
          </>
        );
      case 'THA':
        return (
          <>
            <rect width="24" height="2.4" x="0" y="0" fill="#dc2626" />
            <rect width="24" height="2.4" x="0" y="2.4" fill="#f8fafc" />
            <rect width="24" height="4.4" x="0" y="4.8" fill="#1e3a8a" />
            <rect width="24" height="2.4" x="0" y="9.2" fill="#f8fafc" />
            <rect width="24" height="2.4" x="0" y="11.6" fill="#dc2626" />
          </>
        );
      case 'FIN':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#f8fafc" />
            <rect width="4" height="14" x="7" y="0" fill="#1d4ed8" />
            <rect width="24" height="3.8" x="0" y="5.1" fill="#1d4ed8" />
          </>
        );
      case 'USA':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#f8fafc" />
            <rect width="24" height="2.3" x="0" y="0" fill="#dc2626" />
            <rect width="24" height="2.3" x="0" y="4.6" fill="#dc2626" />
            <rect width="24" height="2.3" x="0" y="9.2" fill="#dc2626" />
            <rect width="10" height="7.5" x="0" y="0" fill="#1e3a8a" />
          </>
        );
      case 'SUI':
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#dc2626" />
            <rect width="3" height="8" x="10.5" y="3" fill="#f8fafc" />
            <rect width="8" height="3" x="8" y="5.5" fill="#f8fafc" />
          </>
        );
      case 'AUT':
        return (
          <>
            <rect width="24" height="4.7" x="0" y="0" fill="#dc2626" />
            <rect width="24" height="4.7" x="0" y="4.7" fill="#f8fafc" />
            <rect width="24" height="4.7" x="0" y="9.4" fill="#dc2626" />
          </>
        );
      default:
        return (
          <>
            <rect width="24" height="14" x="0" y="0" fill="#27272a" />
            <text
              x="12"
              y="10"
              textAnchor="middle"
              fill="#e4e4e7"
              fontSize="7"
              fontWeight="700"
            >
              {c}
            </text>
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 24 14"
      className={`${compact ? 'w-3 h-2' : 'w-4 h-2.5'} rounded-[2px] border border-white/25 shrink-0 shadow-xs`}
    >
      {renderFlagGraphic()}
    </svg>
  );
}

const SIZE_STYLES = {
  xs: {
    box: 'w-9 h-7 rounded-md',
    bar: 'w-1',
    num: 'text-[8px] leading-none',
    code: 'text-[10px] leading-none',
  },
  sm: {
    box: 'w-12 h-9 rounded-lg',
    bar: 'w-1.5',
    num: 'text-[9px] leading-none',
    code: 'text-[11px] leading-none',
  },
  md: {
    box: 'w-14 h-11 rounded-xl',
    bar: 'w-1.5',
    num: 'text-[10px] leading-none',
    code: 'text-xs leading-none',
  },
  lg: {
    box: 'w-16 h-14 rounded-xl',
    bar: 'w-2',
    num: 'text-[11px] leading-none',
    code: 'text-sm leading-none',
  },
};

export default function DriverAvatar({
  variant,
  name,
  nationality,
  shortCode,
  badgeNumber,
  primaryColor = '#dc2626',
  secondaryColor = '#18181b',
  accentColor = '#f97316',
  size = 'md',
  className = '',
}: DriverAvatarProps) {
  const code = deriveThreeLetterCode(name, shortCode);
  const tag = deriveBadgeTag(variant, name, badgeNumber);
  const st = SIZE_STYLES[size];

  return (
    <div
      className={`relative shrink-0 ${st.box} bg-zinc-900 border border-white/15 overflow-hidden flex items-stretch shadow-inner select-none ${className}`}
      style={{
        backgroundImage: `linear-gradient(135deg, ${secondaryColor}66 0%, #09090b 75%)`,
      }}
    >
      {/* Left Vertical Team Color Bar */}
      <div className={`${st.bar} shrink-0 relative`} style={{ backgroundColor: primaryColor }}>
        <div
          className="absolute inset-y-0 right-0 w-[2px]"
          style={{ backgroundColor: accentColor }}
        />
      </div>

      {/* Telemetry Number / Role + 3-Letter Code + Flag */}
      <div className="flex-1 min-w-0 flex flex-col items-center justify-center px-1 gap-0.5">
        <div className="flex items-center justify-center gap-1 w-full">
          <span
            className={`${st.num} font-mono-tabular font-bold tracking-tight`}
            style={{ color: accentColor }}
          >
            {variant === 'DRIVER' ? `#${tag}` : tag}
          </span>
          {nationality && size !== 'xs' && (
            <FlagBadge code={nationality} compact={size === 'sm'} />
          )}
        </div>
        <span className={`${st.code} font-display font-extrabold tracking-wider text-white`}>
          {code}
        </span>
      </div>
    </div>
  );
}
