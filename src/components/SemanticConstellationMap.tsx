import { useMemo } from 'react';
import { X } from 'lucide-react';
import type { ClusterMeta, LexiconEntry, WordClass, WordState } from '../domain/schema';

export interface SemanticConstellationMapProps {
  clusters: ClusterMeta[];
  clusterWords: Map<string, { warm: WordState[]; cold: WordState[] }>;
  lexiconByWordId: Map<string, LexiconEntry>;
  selectedClusterId: string | null;
  onSelectCluster: (clusterId: string | null) => void;
  totalWarm: number;
}

type EdgeRelation = 'near' | 'contrast';

interface SemanticEdge {
  from: string;
  to: string;
  relation: EdgeRelation;
}

const SEMANTIC_EDGES: SemanticEdge[] = [
  { from: 'flattery-servility', to: 'deceit-betrayal', relation: 'near' },
  { from: 'deceit-betrayal', to: 'candor-innocence', relation: 'contrast' },
  { from: 'deceit-betrayal', to: 'contradiction-masking', relation: 'near' },
  { from: 'candor-innocence', to: 'clarity-obscurity', relation: 'near' },
  { from: 'candor-innocence', to: 'polysemy-judgment', relation: 'near' },
  { from: 'arrogance-scorn', to: 'hostility-malice', relation: 'near' },
  { from: 'hostility-malice', to: 'worsening-provocation', relation: 'near' },
  { from: 'hostility-malice', to: 'blame-rebuke', relation: 'near' },
  { from: 'stubborn-unyielding', to: 'polysemy-restraint', relation: 'near' },
  { from: 'stubborn-unyielding', to: 'severity-mildness', relation: 'near' },
  { from: 'speech-reticence', to: 'speech-excess', relation: 'contrast' },
  { from: 'speech-reticence', to: 'caution-prudence', relation: 'near' },
  { from: 'praise-reverence', to: 'blame-rebuke', relation: 'contrast' },
  { from: 'praise-reverence', to: 'flattery-servility', relation: 'near' },
  { from: 'caution-prudence', to: 'rashness-boldness', relation: 'contrast' },
  { from: 'caution-prudence', to: 'prevention-avoidance', relation: 'near' },
  { from: 'rashness-boldness', to: 'cause-consequence', relation: 'near' },
  { from: 'apathy-detachment', to: 'intensity-extremes', relation: 'contrast' },
  { from: 'generosity-mercy', to: 'greed-frugality', relation: 'contrast' },
  { from: 'generosity-mercy', to: 'mitigation-soothing', relation: 'near' },
  { from: 'greed-frugality', to: 'abundance-scarcity', relation: 'near' },
  { from: 'greed-frugality', to: 'polysemy-stewardship', relation: 'near' },
  { from: 'fear-timidity', to: 'caution-prudence', relation: 'near' },
  { from: 'intensity-extremes', to: 'severity-mildness', relation: 'near' },
  { from: 'duration-fleeting', to: 'change-instability', relation: 'near' },
  { from: 'abundance-scarcity', to: 'trivial-momentous', relation: 'near' },
  { from: 'clarity-obscurity', to: 'contradiction-masking', relation: 'contrast' },
  { from: 'contradiction-masking', to: 'support-corroboration', relation: 'contrast' },
  { from: 'mitigation-soothing', to: 'worsening-provocation', relation: 'contrast' },
  { from: 'mitigation-soothing', to: 'polysemy-restraint', relation: 'near' },
  { from: 'prevention-avoidance', to: 'cause-consequence', relation: 'contrast' },
  { from: 'polysemy-restraint', to: 'polysemy-stewardship', relation: 'near' },
  { from: 'polysemy-stewardship', to: 'polysemy-judgment', relation: 'near' },
];

const DOMAIN_SECTIONS: Array<{ domain: WordClass; label: string }> = [
  { domain: 'attitude_posture', label: 'POSTURE' },
  { domain: 'scalar_degree', label: 'SCALE' },
  { domain: 'logical_operator', label: 'LOGIC' },
  { domain: 'polysemy_trap', label: 'SENSES' },
];

const VIEW_W = 360;
const LABEL_X = 12;
const COUNT_X = 186;
const RAIL_X = 202;
const MAX_ARC_REACH = 140; // RAIL_X + MAX_ARC_REACH = 342 <= 360 (18px safe margin)
const ROW_H = 30;
const SECTION_HEADER_H = 22;
const SECTION_GAP = 16;
const TOP_PAD = 8;
const BOTTOM_PAD = 14;

interface PositionedRow {
  cluster: ClusterMeta;
  y: number;
  warmCount: number;
  coldCount: number;
}

interface SectionHeading {
  domain: WordClass;
  label: string;
  y: number;
  ruleY: number;
  isFirst: boolean;
}

export function SemanticConstellationMap({
  clusters,
  clusterWords,
  lexiconByWordId,
  selectedClusterId,
  onSelectCluster,
}: SemanticConstellationMapProps) {
  const { rows, rowById, headings, totalHeight, firstRowY, lastRowY } = useMemo(() => {
    const grouped = new Map<WordClass, ClusterMeta[]>();
    for (const sec of DOMAIN_SECTIONS) grouped.set(sec.domain, []);
    for (const c of clusters) {
      grouped.get(c.targetDomain)?.push(c);
    }

    const laidOutRows: PositionedRow[] = [];
    const byId = new Map<string, PositionedRow>();
    const sectionHeadings: SectionHeading[] = [];

    let cursorY = TOP_PAD;
    DOMAIN_SECTIONS.forEach((sec, secIdx) => {
      const list = grouped.get(sec.domain) ?? [];
      if (list.length === 0) return;

      if (secIdx > 0) {
        cursorY += SECTION_GAP;
      }

      sectionHeadings.push({
        domain: sec.domain,
        label: sec.label,
        ruleY: cursorY,
        y: cursorY + 14,
        isFirst: secIdx === 0,
      });

      cursorY += SECTION_HEADER_H;

      for (const cluster of list) {
        const bucket = clusterWords.get(cluster.clusterId);
        const warmCount = bucket?.warm.length ?? 0;
        const coldCount = bucket?.cold.length ?? 0;
        const row: PositionedRow = {
          cluster,
          y: cursorY + ROW_H / 2,
          warmCount,
          coldCount,
        };
        laidOutRows.push(row);
        byId.set(cluster.clusterId, row);
        cursorY += ROW_H;
      }
    });

    const firstY = laidOutRows[0]?.y ?? TOP_PAD;
    const lastY = laidOutRows[laidOutRows.length - 1]?.y ?? cursorY;

    return {
      rows: laidOutRows,
      rowById: byId,
      headings: sectionHeadings,
      totalHeight: cursorY + BOTTOM_PAD,
      firstRowY: firstY,
      lastRowY: lastY,
    };
  }, [clusters, clusterWords]);

  const neighborsById = useMemo(() => {
    const map = new Map<string, Array<{ clusterId: string; relation: EdgeRelation }>>();
    for (const edge of SEMANTIC_EDGES) {
      if (!rowById.has(edge.from) || !rowById.has(edge.to)) continue;
      if (!map.has(edge.from)) map.set(edge.from, []);
      if (!map.has(edge.to)) map.set(edge.to, []);
      map.get(edge.from)!.push({ clusterId: edge.to, relation: edge.relation });
      map.get(edge.to)!.push({ clusterId: edge.from, relation: edge.relation });
    }
    return map;
  }, [rowById]);

  const selectedNeighbors = useMemo(() => {
    const set = new Set<string>();
    if (!selectedClusterId) return set;
    for (const item of neighborsById.get(selectedClusterId) ?? []) {
      set.add(item.clusterId);
    }
    return set;
  }, [selectedClusterId, neighborsById]);

  const activeRow = selectedClusterId ? rowById.get(selectedClusterId) ?? null : null;
  const activeBucket = selectedClusterId ? clusterWords.get(selectedClusterId) : undefined;
  const activeNeighborLinks = selectedClusterId
    ? (neighborsById.get(selectedClusterId) ?? [])
        .map((link) => ({
          row: rowById.get(link.clusterId),
          relation: link.relation,
        }))
        .filter((x): x is { row: PositionedRow; relation: EdgeRelation } => Boolean(x.row))
    : [];

  return (
    <section
      aria-label="Semantic Territory Arc Map"
      style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
    >
      {/* Sticky editorial inspector when a territory is focused */}
      {activeRow && (
        <div
          className="card-reveal"
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 4,
            padding: '14px 16px',
            borderRadius: '12px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontSize: '17px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    lineHeight: 1.25,
                  }}
                >
                  {activeRow.cluster.name}
                </div>
                {activeRow.warmCount > 0 && (
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 500,
                      fontVariantNumeric: 'tabular-nums',
                      color:
                        activeRow.coldCount > 0
                          ? 'var(--success-ink)'
                          : 'var(--accent-ink)',
                    }}
                  >
                    {activeRow.warmCount}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                  marginTop: '2px',
                }}
              >
                {activeRow.cluster.subtitle}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close territory detail"
              onClick={() => onSelectCluster(null)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: 'var(--bg-page)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <X size={14} strokeWidth={1.6} />
            </button>
          </div>

          {activeBucket && activeBucket.warm.length > 0 && (
            <div
              className="hide-scrollbar"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '6px 10px',
                maxHeight: '116px',
                overflowY: 'auto',
                overscrollBehavior: 'contain',
              }}
            >
              {activeBucket.warm.map((st) => {
                const lex = lexiconByWordId.get(st.wordId);
                return (
                  <div
                    key={st.wordId}
                    style={{
                      minWidth: 0,
                      padding: '6px 9px',
                      borderRadius: '8px',
                      background: st.coldProofed
                        ? 'var(--success-soft)'
                        : 'var(--accent-soft)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '1px',
                    }}
                  >
                    <strong
                      style={{
                        fontFamily: 'var(--font-serif)',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        color: st.coldProofed
                          ? 'var(--success-ink)'
                          : 'var(--accent-ink)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {lex?.lemma ?? st.wordId}
                    </strong>
                    {lex?.primeGloss && (
                      <span
                        style={{
                          fontSize: '11px',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {lex.primeGloss}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeNeighborLinks.length > 0 && (
            <div
              className="hide-scrollbar"
              style={{
                display: 'flex',
                flexWrap: 'nowrap',
                gap: '6px',
                overflowX: 'auto',
              }}
            >
              {activeNeighborLinks.map(({ row: nbr, relation }) => (
                <button
                  key={nbr.cluster.clusterId}
                  type="button"
                  className="tactile-press"
                  onClick={() => onSelectCluster(nbr.cluster.clusterId)}
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 9px',
                    borderRadius: '8px',
                    fontSize: '11px',
                    background: 'var(--bg-page)',
                    color:
                      nbr.warmCount > 0
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                    border:
                      relation === 'contrast'
                        ? '1px dashed var(--border-strong)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  <span>{nbr.cluster.name}</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>
                    {relation === 'contrast' ? 'vs' : 'near'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Continuous grouped vertical arc diagram */}
      <div
        style={{
          borderRadius: '14px',
          background: 'var(--bg-surface)',
          padding: '10px 6px 6px',
        }}
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${totalHeight}`}
          width="100%"
          role="img"
          aria-label="Grouped vertical semantic arc diagram"
          style={{
            display: 'block',
            width: '100%',
            height: 'auto',
            overflow: 'visible',
          }}
        >
          {/* Unbroken hairline vertical rail connecting all 4 domains */}
          <line
            x1={RAIL_X}
            y1={firstRowY}
            x2={RAIL_X}
            y2={lastRowY}
            stroke="var(--border-strong)"
            strokeWidth={1}
            strokeOpacity={0.28}
          />

          {/* Right-column semi-elliptical semantic arcs */}
          {SEMANTIC_EDGES.map((edge) => {
            const a = rowById.get(edge.from);
            const b = rowById.get(edge.to);
            if (!a || !b) return null;

            const y1 = Math.min(a.y, b.y);
            const y2 = Math.max(a.y, b.y);
            const span = y2 - y1;
            const rx = Math.min(MAX_ARC_REACH, 16 + Math.pow(span, 0.78) * 1.12);
            const ry = span / 2;

            const isIncident =
              selectedClusterId !== null &&
              (edge.from === selectedClusterId || edge.to === selectedClusterId);
            const anyLit = a.warmCount > 0 || b.warmCount > 0;
            const isContrast = edge.relation === 'contrast';

            let stroke = 'var(--border-strong)';
            let strokeOpacity = anyLit ? 0.34 : 0.12;
            let strokeWidth = anyLit ? 1 : 0.75;

            if (selectedClusterId) {
              if (isIncident) {
                stroke = isContrast ? 'var(--text-primary)' : 'var(--accent)';
                strokeOpacity = isContrast ? 0.74 : 0.92;
                strokeWidth = isContrast ? 1.35 : 1.5;
              } else {
                strokeOpacity = 0.06;
                strokeWidth = 0.7;
              }
            } else if (anyLit) {
              stroke = 'var(--accent)';
            }

            return (
              <path
                key={`${edge.from}-${edge.to}`}
                d={`M ${RAIL_X} ${y1} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${RAIL_X} ${y2}`}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeOpacity={strokeOpacity}
                strokeDasharray={isContrast && (isIncident || !selectedClusterId) ? '3.5 3' : undefined}
                style={{ transition: 'stroke-opacity 160ms ease, stroke-width 160ms ease' }}
              />
            );
          })}

          {/* Subtle section rules & domain eyebrows on left label track only */}
          {headings.map((h) => (
            <g key={h.domain} opacity={selectedClusterId ? 0.55 : 0.9}>
              {!h.isFirst && (
                <line
                  x1={LABEL_X}
                  y1={h.ruleY}
                  x2={RAIL_X - 12}
                  y2={h.ruleY}
                  stroke="var(--border-subtle)"
                  strokeWidth={1}
                />
              )}
              <text
                x={LABEL_X}
                y={h.y}
                fontSize={10}
                fontWeight={600}
                letterSpacing="0.12em"
                fill="var(--text-muted)"
                style={{ userSelect: 'none' }}
              >
                {h.label}
              </text>
            </g>
          ))}

          {/* 32 interactive flat cluster rows */}
          {rows.map((row) => {
            const id = row.cluster.clusterId;
            const isSelected = selectedClusterId === id;
            const isNeighbor = selectedNeighbors.has(id);
            const isLit = row.warmCount > 0;
            const isCold = row.coldCount > 0;
            const dimmed = selectedClusterId !== null && !isSelected && !isNeighbor;

            const dotFill = isCold
              ? 'var(--success)'
              : isLit
                ? 'var(--accent)'
                : 'var(--border-strong)';
            const dotRadius = isSelected ? 4.5 : isCold ? 4 : isLit ? 3.5 : 2.1;

            const labelFill =
              isSelected || isLit || isNeighbor
                ? 'var(--text-primary)'
                : 'var(--text-muted)';

            return (
              <g
                key={id}
                data-testid="cluster-tile"
                role="button"
                tabIndex={0}
                aria-label={`${row.cluster.name}: ${row.warmCount} encountered`}
                aria-pressed={isSelected}
                onClick={() => onSelectCluster(isSelected ? null : id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCluster(isSelected ? null : id);
                  }
                }}
                opacity={dimmed ? 0.24 : 1}
                style={{ cursor: 'pointer', transition: 'opacity 160ms ease' }}
              >
                {/* Row touch target & subtle active surface */}
                <rect
                  x={4}
                  y={row.y - ROW_H / 2 + 1}
                  width={RAIL_X + 12}
                  height={ROW_H - 2}
                  rx={7}
                  fill={isSelected ? 'var(--bg-page)' : 'transparent'}
                />

                {/* Cluster name */}
                <text
                  x={LABEL_X}
                  y={row.y + 4}
                  fontSize={12.5}
                  fontWeight={isSelected ? 600 : isLit ? 500 : 400}
                  fill={labelFill}
                  style={{ userSelect: 'none' }}
                >
                  {row.cluster.name}
                </text>

                {/* Encountered count only when > 0 (zero empty 0 noise) */}
                {row.warmCount > 0 && (
                  <text
                    x={COUNT_X}
                    y={row.y + 3.5}
                    textAnchor="end"
                    fontSize={11}
                    fontWeight={500}
                    fill={isCold ? 'var(--success-ink)' : 'var(--accent-ink)'}
                    style={{ fontVariantNumeric: 'tabular-nums', userSelect: 'none' }}
                  >
                    {row.warmCount}
                  </text>
                )}

                {/* Crisp flat focus ring (zero blur / zero glow) */}
                {isSelected && (
                  <circle
                    cx={RAIL_X}
                    cy={row.y}
                    r={7.5}
                    fill="none"
                    stroke={dotFill}
                    strokeWidth={1}
                    strokeOpacity={0.7}
                  />
                )}

                {/* Pure 2D flat dot anchored on the vertical rail */}
                <circle
                  cx={RAIL_X}
                  cy={row.y}
                  r={dotRadius}
                  fill={dotFill}
                  fillOpacity={!isLit && !isSelected ? 0.65 : 1}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
