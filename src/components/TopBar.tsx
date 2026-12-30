import { BatteryLow, BookOpen, Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../domain/schema';

export interface TopBarProps {
  targetScore: number;
  sceneLabel: string;
  battery1Pct: boolean;
  theme: ThemePreference;
  onOpenLedger: () => void;
  onToggleBattery1Pct: () => void;
  onCycleTheme: () => void;
}

export function TopBar({
  targetScore,
  sceneLabel,
  battery1Pct,
  theme,
  onOpenLedger,
  onToggleBattery1Pct,
  onCycleTheme,
}: TopBarProps) {
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 20,
        background: 'var(--bg-page)',
        borderBottom: '1px solid var(--border-subtle)',
        padding: '10px 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
      }}
    >
      <button
        type="button"
        onClick={onOpenLedger}
        aria-label={`${targetScore} · Ledger`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '7px',
          padding: '6px 11px',
          borderRadius: '999px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          fontSize: '13px',
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          color: 'var(--text-primary)',
        }}
      >
        <BookOpen size={14} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
        <span>{targetScore} · Ledger</span>
      </button>

      <span
        style={{
          fontSize: '12.5px',
          color: 'var(--text-muted)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: '140px',
        }}
      >
        {sceneLabel}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <button
          type="button"
          onClick={onToggleBattery1Pct}
          aria-label={battery1Pct ? 'Disable 1% Mode' : 'Enable 1% Mode'}
          aria-pressed={battery1Pct}
          title="1% Mode: zero stops, pure inline whispers"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '6px 9px',
            borderRadius: '999px',
            background: battery1Pct ? 'var(--accent-soft)' : 'transparent',
            border: `1px solid ${battery1Pct ? 'var(--accent)' : 'var(--border-subtle)'}`,
            fontSize: '12px',
            fontWeight: 500,
            color: battery1Pct ? 'var(--accent-ink)' : 'var(--text-secondary)',
          }}
        >
          <BatteryLow size={15} strokeWidth={1.6} />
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
            borderRadius: '999px',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <ThemeIcon size={15} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
