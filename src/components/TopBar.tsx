import { BatteryLow, BookOpen, Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../domain/schema';

export interface TopBarProps {
  targetScore: number;
  sceneLabel: string;
  progressPct?: number;
  battery1Pct: boolean;
  theme: ThemePreference;
  onOpenLedger: () => void;
  onToggleBattery1Pct: () => void;
  onCycleTheme: () => void;
}

export function TopBar({
  targetScore,
  sceneLabel,
  progressPct = 0,
  battery1Pct,
  theme,
  onOpenLedger,
  onToggleBattery1Pct,
  onCycleTheme,
}: TopBarProps) {
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const clampedPct = Math.max(0, Math.min(100, progressPct));

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 20,
        background: 'var(--bg-page)',
        padding: '10px 18px 11px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      }}
    >
      <button
        type="button"
        onClick={onOpenLedger}
        aria-label={`Open Ledger (target V${targetScore})`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '7px',
          padding: '6px 4px',
          fontSize: '14px',
          fontWeight: 500,
          color: 'var(--text-primary)',
        }}
      >
        <BookOpen size={17} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
        <span>Ledger</span>
      </button>

      <span
        style={{
          fontSize: '12px',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: '150px',
        }}
      >
        {sceneLabel}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <button
          type="button"
          onClick={onToggleBattery1Pct}
          aria-label={battery1Pct ? 'Disable 1% Mode' : 'Enable 1% Mode'}
          aria-pressed={battery1Pct}
          title="1% Mode: zero stops, pure inline glosses"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '6px 8px',
            borderRadius: '8px',
            background: battery1Pct ? 'var(--accent-soft)' : 'transparent',
            fontSize: '12px',
            fontWeight: 500,
            color: battery1Pct ? 'var(--accent-ink)' : 'var(--text-muted)',
          }}
        >
          <BatteryLow size={16} strokeWidth={1.6} />
          <span>1%</span>
        </button>

        <button
          type="button"
          onClick={onCycleTheme}
          aria-label={`Theme: ${theme}`}
          title={`Theme: ${theme} (tap to switch)`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            color: 'var(--text-muted)',
          }}
        >
          <ThemeIcon size={16} strokeWidth={1.6} />
        </button>
      </div>

      {/* Whisper-thin Apple Books style scene reading progress hairline */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '1.5px',
          background: 'var(--border-subtle)',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${clampedPct}%`,
            background: 'var(--accent)',
            opacity: 0.65,
            transition: 'width 0.25s ease',
          }}
        />
      </div>
    </header>
  );
}
