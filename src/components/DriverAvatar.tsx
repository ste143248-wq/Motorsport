import { useId } from 'react';

export type AvatarVariant = 'DRIVER' | 'STAFF' | 'MECHANIC';

interface DriverAvatarProps {
  variant: AvatarVariant;
  name: string;
  nationality?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function FlagBadge({ code }: { code?: string }) {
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
      className="w-4 h-2.5 rounded-[2px] border border-white/25 shrink-0 shadow-sm"
    >
      {renderFlagGraphic()}
    </svg>
  );
}

const SIZE_CLASSES = {
  xs: 'w-7 h-7 rounded-lg',
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
};

export default function DriverAvatar({
  variant,
  name,
  nationality,
  primaryColor = '#dc2626',
  secondaryColor = '#18181b',
  accentColor = '#f97316',
  size = 'md',
  className = '',
}: DriverAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const hash = hashString(name);
  const skinTones = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac'];
  const hairTones = ['#18181b', '#3f2a1d', '#713f12', '#a16207', '#71717a'];
  const skin = skinTones[hash % skinTones.length];
  const hair = hairTones[(hash >> 3) % hairTones.length];

  return (
    <div className={`relative shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full rounded-[inherit] border border-white/15 bg-zinc-900 overflow-hidden shadow-inner"
      >
        <defs>
          <linearGradient id={`bg_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id={`shell_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={primaryColor} />
            <stop offset="72%" stopColor={secondaryColor} />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id={`visor_${uid}`} x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0%" stopColor="#09090b" />
            <stop offset="45%" stopColor={accentColor} stopOpacity="0.82" />
            <stop offset="85%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
        </defs>

        <rect width="64" height="64" fill={`url(#bg_${uid})`} />

        {/* Subtle ambient team glow behind silhouette */}
        <circle cx="32" cy="30" r="24" fill={primaryColor} opacity="0.16" />

        {variant === 'DRIVER' ? (
          <g>
            {/* Racing Suit Shoulders & Nomex Collar */}
            <path
              d="M8 64 C10 51, 20 47, 32 47 C44 47, 54 51, 56 64 Z"
              fill={primaryColor}
              stroke="#ffffff24"
              strokeWidth="1"
            />
            <path d="M22 48 L32 58 L42 48" fill={secondaryColor} />
            <path d="M26 49 L32 55 L38 49" fill={accentColor} />

            {/* Full-Face F1 Aerodynamic Helmet Shell */}
            <path
              d="M15 30 C15 15, 24 9, 34 9 C45 9, 52 17, 52 29 C52 38, 49 46, 40 48 L22 48 C17 46, 15 39, 15 30 Z"
              fill={`url(#shell_${uid})`}
              stroke="#ffffff38"
              strokeWidth="1.2"
            />
            {/* Rear Aero Spoiler Lip */}
            <path
              d="M14 25 L9 22 L11 31 L16 32 Z"
              fill={secondaryColor}
              stroke={accentColor}
              strokeWidth="0.9"
            />
            {/* Crown Intake Scoop + Livery Stripe */}
            <path
              d="M22 14 C28 11, 38 11, 45 16 L41 20 C35 16, 28 16, 23 19 Z"
              fill={accentColor}
            />
            <path
              d="M17 36 L49 32 L48 36 L18 40 Z"
              fill={accentColor}
              opacity="0.9"
            />
            {/* Metallic Iridium Visor */}
            <path
              d="M25 22 L49 21 C51 24, 51 31, 48 34 L26 34 C23 31, 23 25, 25 22 Z"
              fill={`url(#visor_${uid})`}
              stroke="#e4e4e7"
              strokeWidth="0.9"
            />
            {/* Visor Specular Streak */}
            <path
              d="M28 24 L37 24 L31 32 L27 32 Z"
              fill="#ffffff"
              opacity="0.34"
            />
            {/* Chin Vent & HANS anchor */}
            <rect x="38" y="39" width="7" height="3" rx="1.5" fill="#09090b" stroke="#ffffff33" strokeWidth="0.6" />
            <circle cx="24" cy="40" r="2.2" fill="#e4e4e7" stroke="#09090b" strokeWidth="0.8" />
          </g>
        ) : variant === 'MECHANIC' ? (
          <g>
            {/* Fireproof Pit Crew Overalls */}
            <path
              d="M8 64 C10 50, 20 46, 32 46 C44 46, 54 50, 56 64 Z"
              fill={secondaryColor}
              stroke="#ffffff20"
              strokeWidth="1"
            />
            <path d="M18 48 L24 64 M46 48 L40 64" stroke={accentColor} strokeWidth="2.5" />
            {/* Pit-Crew Open-Visor Safety Helmet */}
            <path
              d="M17 29 C17 16, 24 10, 32 10 C42 10, 48 17, 48 29 C48 39, 42 46, 32 46 C22 46, 17 39, 17 29 Z"
              fill={`url(#shell_${uid})`}
              stroke="#ffffff35"
              strokeWidth="1.2"
            />
            {/* Visor Shield (half-tinted clear safety shield) */}
            <path
              d="M22 23 L45 23 C46 27, 45 33, 42 36 L25 36 C22 33, 21 27, 22 23 Z"
              fill="#38bdf8"
              fillOpacity="0.32"
              stroke="#e4e4e7"
              strokeWidth="0.9"
            />
            {/* Face inside shield */}
            <rect x="27" y="25" width="12" height="10" rx="4" fill={skin} opacity="0.82" />
            <circle cx="30" cy="29" r="1.1" fill="#18181b" />
            <circle cx="36" cy="29" r="1.1" fill="#18181b" />
            {/* Intercom Headset Boom Mic */}
            <circle cx="19" cy="31" r="4" fill="#09090b" stroke={accentColor} strokeWidth="1.2" />
            <path d="M21 33 L32 39" stroke="#d4d4d8" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="33" cy="39" r="1.6" fill="#18181b" />
          </g>
        ) : (
          <g>
            {/* Team Polo / Engineer Pit-Wall Jacket */}
            <path
              d="M8 64 C10 50, 20 46, 32 46 C44 46, 54 50, 56 64 Z"
              fill={primaryColor}
              stroke="#ffffff24"
              strokeWidth="1"
            />
            <path d="M24 47 L32 58 L40 47" fill={secondaryColor} />
            <line x1="32" y1="53" x2="32" y2="64" stroke={accentColor} strokeWidth="2" />

            {/* Neck & Head */}
            <rect x="27" y="38" width="10" height="10" rx="4" fill={skin} />
            <ellipse cx="32" cy="28" rx="11" ry="13" fill={skin} />
            {/* Hair */}
            <path
              d="M21 25 C21 15, 28 13, 33 13 C39 13, 43 17, 43 25 C40 20, 26 20, 21 25 Z"
              fill={hair}
            />
            {/* Eyes */}
            <circle cx="28.5" cy="28" r="1.2" fill="#18181b" />
            <circle cx="35.5" cy="28" r="1.2" fill="#18181b" />

            {/* Pit-Wall Radio Headset & Boom Mic */}
            <path
              d="M19 28 C19 14, 45 14, 45 28"
              fill="none"
              stroke="#27272a"
              strokeWidth="2.8"
            />
            <rect x="16" y="24" width="5" height="9" rx="2.5" fill={secondaryColor} stroke={accentColor} strokeWidth="1" />
            <rect x="43" y="24" width="5" height="9" rx="2.5" fill={secondaryColor} stroke={accentColor} strokeWidth="1" />
            <path d="M19 32 L29 37" stroke="#d4d4d8" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="30" cy="37" r="1.5" fill="#09090b" />
          </g>
        )}
      </svg>

      {nationality && (size === 'md' || size === 'lg') && (
        <div className="absolute -bottom-1 -right-1">
          <FlagBadge code={nationality} />
        </div>
      )}
    </div>
  );
}
