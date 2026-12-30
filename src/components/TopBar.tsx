import { useState } from 'react';
import {
  BatteryLow,
  ChevronDown,
  Compass,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';
import type { ThemePreference } from '../domain/schema';

export interface SceneNavOption {
  sceneId: string;
  sceneNumber: number;
  title: string;
}

export interface ActNavOption {
  actNumber: number;
  title: string;
  firstSceneId: string;
}

export interface TopBarProps {
  targetScore: number;
  sceneLabel: string;
  currentSceneId?: string;
  currentActNumber?: number;
  scenesInAct?: SceneNavOption[];
  acts?: ActNavOption[];
  onSelectScene?: (sceneId: string) => void;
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
  currentSceneId,
  currentActNumber,
  scenesInAct = [],
  acts = [],
  onSelectScene,
  progressPct = 0,
  battery1Pct,
  theme,
  onOpenLedger,
  onToggleBattery1Pct,
  onCycleTheme,
}: TopBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'scenes' | 'acts'>('scenes');
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const clampedPct = Math.max(0, Math.min(100, progressPct));
  const hasMultipleActs = acts.length > 1;
  const canPickScene =
    (scenesInAct.length > 1 || hasMultipleActs) && Boolean(onSelectScene);

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 20,
        background: 'var(--bg-page)',
        padding: 'calc(10px + var(--safe-top)) clamp(14px, 4vw, 18px) 11px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      }}
    >
      <button
        type="button"
        className="tactile-press"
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
        <Compass size={17} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
        <span>Ledger</span>
      </button>

      {canPickScene ? (
        <button
          type="button"
          className="tactile-press"
          onClick={() => setPickerOpen((open) => !open)}
          aria-expanded={pickerOpen}
          aria-label={sceneLabel}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '5px 8px',
            borderRadius: '8px',
            fontSize: '12px',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: pickerOpen ? 'var(--text-primary)' : 'var(--text-muted)',
            background: pickerOpen ? 'var(--bg-surface)' : 'transparent',
            maxWidth: '160px',
          }}
        >
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {sceneLabel}
          </span>
          <ChevronDown
            size={13}
            strokeWidth={1.7}
            style={{
              transform: pickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 180ms var(--ease-editorial)',
            }}
          />
        </button>
      ) : (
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
      )}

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
            transition: 'width 200ms var(--ease-editorial)',
          }}
        />
      </div>

      {/* Quiet Scene Switcher Sheet */}
      {pickerOpen && canPickScene && (
        <>
          <div
            className="sheet-backdrop"
            onClick={() => setPickerOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              top: 'calc(52px + var(--safe-top))',
              zIndex: 24,
              background: 'rgba(15, 14, 12, 0.35)',
            }}
          />
          <nav
            className="popover-enter"
            aria-label="Chapter navigation"
            style={{
              position: 'absolute',
              top: '100%',
              left: '14px',
              right: '14px',
              marginTop: '6px',
              zIndex: 25,
              padding: '8px',
              borderRadius: '14px',
              background: 'var(--bg-surface)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              maxHeight: '65dvh',
              overflowY: 'auto',
            }}
          >
            {hasMultipleActs && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  padding: '3px',
                  borderRadius: '10px',
                  background: 'var(--bg-elevated)',
                  gap: '3px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPickerTab('scenes')}
                  style={{
                    padding: '6px 8px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: pickerTab === 'scenes' ? 600 : 500,
                    background:
                      pickerTab === 'scenes' ? 'var(--bg-page)' : 'transparent',
                    color:
                      pickerTab === 'scenes'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                  }}
                >
                  {currentActNumber ? `Act ${currentActNumber} Scenes` : 'Scenes'}
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTab('acts')}
                  style={{
                    padding: '6px 8px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: pickerTab === 'acts' ? 600 : 500,
                    background:
                      pickerTab === 'acts' ? 'var(--bg-page)' : 'transparent',
                    color:
                      pickerTab === 'acts'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                  }}
                >
                  All Acts ({acts.length})
                </button>
              </div>
            )}

            {pickerTab === 'scenes' || !hasMultipleActs
              ? scenesInAct.map((sc) => {
                  const active = sc.sceneId === currentSceneId;
                  return (
                    <button
                      key={sc.sceneId}
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        onSelectScene?.(sc.sceneId);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '12px',
                        padding: '11px 12px',
                        borderRadius: '10px',
                        background: active ? 'var(--bg-page)' : 'transparent',
                        textAlign: 'left',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12px',
                          fontVariantNumeric: 'tabular-nums',
                          color: active ? 'var(--accent)' : 'var(--text-muted)',
                          fontWeight: 600,
                          width: '18px',
                          flexShrink: 0,
                        }}
                      >
                        {sc.sceneNumber}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-serif)',
                          fontSize: '15.5px',
                          fontWeight: active ? 600 : 400,
                          color: active
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {sc.title}
                      </span>
                    </button>
                  );
                })
              : acts.map((act) => {
                  const active = act.actNumber === currentActNumber;
                  return (
                    <button
                      key={act.actNumber}
                      type="button"
                      onClick={() => {
                        setPickerOpen(false);
                        setPickerTab('scenes');
                        onSelectScene?.(act.firstSceneId);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: active ? 'var(--bg-page)' : 'transparent',
                        textAlign: 'left',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12px',
                          fontVariantNumeric: 'tabular-nums',
                          color: active ? 'var(--accent)' : 'var(--text-muted)',
                          fontWeight: 600,
                          width: '22px',
                          flexShrink: 0,
                        }}
                      >
                        {act.actNumber}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-serif)',
                          fontSize: '15px',
                          fontWeight: active ? 600 : 400,
                          color: active
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {act.title}
                      </span>
                    </button>
                  );
                })}
          </nav>
        </>
      )}
    </header>
  );
}
