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

interface PositionedNode {
  cluster: ClusterMeta;
  x: number;
  y: number;
  sectorIdx: number;
  warmCount: number;
  coldCount: number;
  radius: number;
  driftClass: string;
  driftDelay: string;
}

// Semantic links between neighboring territories across the GRE web
const SEMANTIC_EDGES: Array<[string, string]> = [
  ['flattery-servility', 'deceit-betrayal'],
  ['deceit-betrayal', 'contradiction-masking'],
  ['candor-innocence', 'clarity-obscurity'],
  ['candor-innocence', 'polysemy-judgment'],
  ['arrogance-scorn', 'hostility-malice'],
  ['hostility-malice', 'worsening-provocation'],
  ['hostility-malice', 'blame-rebuke'],
  ['stubborn-unyielding', 'polysemy-restraint'],
  ['stubborn-unyielding', 'severity-mildness'],
  ['speech-reticence', 'speech-excess'],
  ['speech-reticence', 'caution-prudence'],
  ['praise-reverence', 'blame-rebuke'],
  ['praise-reverence', 'flattery-servility'],
  ['caution-prudence', 'rashness-boldness'],
  ['caution-prudence', 'prevention-avoidance'],
  ['rashness-boldness', 'cause-consequence'],
  ['apathy-detachment', 'intensity-extremes'],
  ['generosity-mercy', 'greed-frugality'],
  ['generosity-mercy', 'mitigation-soothing'],
  ['greed-frugality', 'abundance-scarcity'],
  ['greed-frugality', 'polysemy-stewardship'],
  ['fear-timidity', 'caution-prudence'],
  ['intensity-extremes', 'severity-mildness'],
  ['duration-fleeting', 'change-instability'],
  ['abundance-scarcity', 'trivial-momentous'],
  ['clarity-obscurity', 'contradiction-masking'],
  ['contradiction-masking', 'support-corroboration'],
  ['mitigation-soothing', 'worsening-provocation'],
  ['mitigation-soothing', 'polysemy-restraint'],
  ['prevention-avoidance', 'cause-consequence'],
  ['polysemy-restraint', 'polysemy-stewardship'],
  ['polysemy-stewardship', 'polysemy-judgment'],
];

const SECTORS: Array<{
  domain: WordClass;
  shortLabel: string;
  startDeg: number;
  endDeg: number;
  labelDeg: number;
}> = [
  // Posture has 16 clusters -> gets a generous 180° top hemisphere
  {
    domain: 'attitude_posture',
    shortLabel: 'POSTURE',
    startDeg: -172,
    endDeg: -8,
    labelDeg: -90,
  },
  // Scale has 6 clusters -> bottom-right sector (68°)
  {
    domain: 'scalar_degree',
    shortLabel: 'SCALE',
    startDeg: 6,
    endDeg: 70,
    labelDeg: 38,
  },
  // Logic has 7 clusters -> bottom-left-center sector (72°)
  {
    domain: 'logical_operator',
    shortLabel: 'LOGIC',
    startDeg: 82,
    endDeg: 146,
    labelDeg: 114,
  },
  // Double Meanings has 3 clusters -> crisp left wedge (30°)
  {
    domain: 'polysemy_trap',
    shortLabel: 'SENSES',
    startDeg: 156,
    endDeg: 184,
    labelDeg: 170,
  },
];

const CX = 180;
const CY = 180;
const OUTER_R = 152;
const INNER_R = 72;
const MID_R = 114;

function polarToCartesian(r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((CX + r * Math.cos(rad)).toFixed(2)),
    y: Number((CY + r * Math.sin(rad)).toFixed(2)),
  };
}

export function SemanticConstellationMap({
  clusters,
  clusterWords,
  lexiconByWordId,
  selectedClusterId,
  onSelectCluster,
  totalWarm,
}: SemanticConstellationMapProps) {
  const { nodes, nodeById, neighborIds } = useMemo(() => {
    const positioned: PositionedNode[] = [];
    const byId = new Map<string, PositionedNode>();

    SECTORS.forEach((sector, sIdx) => {
      const group = clusters.filter((c) => c.targetDomain === sector.domain);
      const count = group.length;
      const span = sector.endDeg - sector.startDeg;

      group.forEach((cluster, idx) => {
        // Alternate between inner and outer orbital rings so floating spheres never collide
        let r: number;
        let angleDeg: number;
        if (count >= 12) {
          // 16 posture nodes: 6 on inner ring, 10 on outer ring
          const isInner = idx % 3 === 1;
          const innerCount = Math.floor((count + 1) / 3);
          const outerCount = count - innerCount;
          if (isInner) {
            const innerIdx = Math.floor(idx / 3);
            r = INNER_R + (innerIdx % 2 === 0 ? 4 : 14);
            angleDeg =
              sector.startDeg + ((innerIdx + 0.5) / innerCount) * span;
          } else {
            const outerIdx = idx - Math.floor((idx + 1) / 3);
            r = OUTER_R - 14 - (outerIdx % 2 === 0 ? 0 : 12);
            angleDeg =
              sector.startDeg + ((outerIdx + 0.5) / outerCount) * span;
          }
        } else if (count >= 5) {
          const isInner = idx % 2 === 0;
          r = isInner ? INNER_R + 14 : OUTER_R - 20;
          angleDeg = sector.startDeg + ((idx + 0.5) / count) * span;
        } else {
          // 3 senses nodes: staggered nicely along the left wedge
          const rings = [INNER_R + 14, MID_R + 2, OUTER_R - 16];
          r = rings[idx % rings.length];
          angleDeg = sector.startDeg + ((idx + 0.5) / count) * span;
        }

        const pt = polarToCartesian(r, angleDeg);
        const bucket = clusterWords.get(cluster.clusterId);
        const warmCount = bucket?.warm.length ?? 0;
        const coldCount = bucket?.cold.length ?? 0;
        const radius =
          warmCount > 0
            ? Math.min(13, 7.5 + Math.log2(warmCount + 1) * 2.4)
            : 5.2;

        const node: PositionedNode = {
          cluster,
          x: pt.x,
          y: pt.y,
          sectorIdx: sIdx,
          warmCount,
          coldCount,
          radius,
          driftClass: idx % 2 === 0 ? 'orb-drift-a' : 'orb-drift-b',
          driftDelay: `${((idx * 0.43 + sIdx * 0.7) % 4).toFixed(2)}s`,
        };
        positioned.push(node);
        byId.set(cluster.clusterId, node);
      });
    });

    const neighbors = new Set<string>();
    if (selectedClusterId) {
      neighbors.add(selectedClusterId);
      for (const [a, b] of SEMANTIC_EDGES) {
        if (a === selectedClusterId) neighbors.add(b);
        if (b === selectedClusterId) neighbors.add(a);
      }
    }

    return { nodes: positioned, nodeById: byId, neighborIds: neighbors };
  }, [clusters, clusterWords, selectedClusterId]);

  const selectedNode = selectedClusterId ? nodeById.get(selectedClusterId) ?? null : null;
  const selectedBucket = selectedClusterId ? clusterWords.get(selectedClusterId) : null;
  const connectedNodes = useMemo(() => {
    if (!selectedClusterId) return [];
    const list: PositionedNode[] = [];
    for (const [a, b] of SEMANTIC_EDGES) {
      const otherId =
        a === selectedClusterId ? b : b === selectedClusterId ? a : null;
      if (!otherId) continue;
      const other = nodeById.get(otherId);
      if (other && !list.includes(other)) list.push(other);
    }
    return list;
  }, [selectedClusterId, nodeById]);

  // Sector boundary rays
  const sectorBoundaries = [-176, -2, 76, 151];

  return (
    <section
      aria-label="Semantic constellation map"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <div
        style={{
          position: 'relative',
          borderRadius: '18px',
          background: 'var(--bg-surface)',
          padding: '8px',
          overflow: 'hidden',
        }}
      >
        <svg
          viewBox="0 0 360 360"
          role="img"
          aria-label="32 semantic territories constellation"
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            touchAction: 'manipulation',
          }}
        >
          <defs>
            {/* Glowing warm amber sphere gradient */}
            <radialGradient id="orb-warm" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="var(--accent-ink)" stopOpacity="1" />
              <stop offset="65%" stopColor="var(--accent)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.55" />
            </radialGradient>

            {/* Glowing sage Cold-Proofed sphere gradient */}
            <radialGradient id="orb-cold" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="var(--success-ink)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--success-ink)" stopOpacity="0.55" />
            </radialGradient>

            {/* Dormant muted sphere gradient */}
            <radialGradient id="orb-idle" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="var(--text-muted)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--bg-elevated)" stopOpacity="0.9" />
            </radialGradient>

            {/* Soft ambient halo for lit nodes */}
            <radialGradient id="orb-halo-warm" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="orb-halo-cold" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--success-ink)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--success-ink)" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Layer 1: Concentric astrolabe orbital rings & 4 sector dividers */}
          <g fill="none" stroke="var(--border-subtle)" strokeWidth="0.9">
            <circle cx={CX} cy={CY} r={34} />
            <circle cx={CX} cy={CY} r={INNER_R + 8} strokeDasharray="2 4" />
            <circle cx={CX} cy={CY} r={MID_R} strokeDasharray="2 5" opacity="0.65" />
            <circle cx={CX} cy={CY} r={OUTER_R} />
            {sectorBoundaries.map((deg) => {
              const p1 = polarToCartesian(34, deg);
              const p2 = polarToCartesian(OUTER_R, deg);
              return (
                <line
                  key={deg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  opacity="0.7"
                />
              );
            })}
          </g>

          {/* Quiet sector rim labels */}
          <g
            fontFamily="var(--font-sans)"
            fontSize="9"
            fontWeight="600"
            letterSpacing="1.4"
            fill="var(--text-muted)"
            textAnchor="middle"
            style={{ pointerEvents: 'none', userSelect: 'none' }}
          >
            {SECTORS.map((s) => {
              const pos = polarToCartesian(OUTER_R + 14, s.labelDeg);
              return (
                <text key={s.domain} x={pos.x} y={pos.y + 3}>
                  {s.shortLabel}
                </text>
              );
            })}
          </g>

          {/* Layer 2: Curved Bezier constellation filaments connecting related territories */}
          <g fill="none">
            {SEMANTIC_EDGES.map(([aId, bId]) => {
              const a = nodeById.get(aId);
              const b = nodeById.get(bId);
              if (!a || !b) return null;

              const isFocusedEdge =
                selectedClusterId !== null &&
                (aId === selectedClusterId || bId === selectedClusterId);
              const eitherLit = a.warmCount > 0 || b.warmCount > 0;
              const bothLit = a.warmCount > 0 && b.warmCount > 0;

              // Gently bow curve toward the center for organic astrolabe bundling
              const midX = (a.x + b.x) / 2;
              const midY = (a.y + b.y) / 2;
              const ctrlX = midX + (CX - midX) * 0.22;
              const ctrlY = midY + (CY - midY) * 0.22;

              const stroke = isFocusedEdge || bothLit
                ? 'var(--accent)'
                : eitherLit
                  ? 'var(--accent)'
                  : 'var(--text-muted)';

              const opacity = selectedClusterId
                ? isFocusedEdge
                  ? 0.72
                  : 0.06
                : bothLit
                  ? 0.5
                  : eitherLit
                    ? 0.24
                    : 0.12;

              return (
                <path
                  key={`${aId}-${bId}`}
                  d={`M ${a.x} ${a.y} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${b.x} ${b.y}`}
                  stroke={stroke}
                  strokeWidth={isFocusedEdge ? 1.4 : bothLit ? 1.15 : 0.85}
                  opacity={opacity}
                  style={{ transition: 'opacity 200ms ease' }}
                />
              );
            })}
          </g>

          {/* Center compass core: tap to clear selection */}
          <g
            onClick={() => onSelectCluster(null)}
            style={{ cursor: selectedClusterId ? 'pointer' : 'default' }}
          >
            <circle
              cx={CX}
              cy={CY}
              r={26}
              fill="var(--bg-page)"
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />
            <text
              x={CX}
              y={CY - 1}
              textAnchor="middle"
              fontFamily="var(--font-serif)"
              fontSize="15"
              fontWeight="500"
              fill="var(--text-primary)"
            >
              {totalWarm}
            </text>
            <text
              x={CX}
              y={CY + 11}
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontSize="7.5"
              letterSpacing="0.8"
              fill="var(--text-muted)"
            >
              LIT
            </text>
          </g>

          {/* Layer 3: 32 Floating Interactive Sphere Nodes */}
          <g>
            {nodes.map((node) => {
              const isSelected = selectedClusterId === node.cluster.clusterId;
              const isNeighbor = neighborIds.has(node.cluster.clusterId);
              const dimmed = selectedClusterId !== null && !isNeighbor;
              const isCold = node.coldCount > 0;
              const isWarm = node.warmCount > 0;

              const fill = isCold
                ? 'url(#orb-cold)'
                : isWarm
                  ? 'url(#orb-warm)'
                  : 'url(#orb-idle)';

              return (
                <g
                  key={node.cluster.clusterId}
                  data-testid="cluster-tile"
                  role="button"
                  tabIndex={0}
                  aria-label={node.cluster.name}
                  aria-pressed={isSelected}
                  onClick={() =>
                    onSelectCluster(isSelected ? null : node.cluster.clusterId)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCluster(isSelected ? null : node.cluster.clusterId);
                    }
                  }}
                  style={{
                    cursor: 'pointer',
                    opacity: dimmed ? 0.2 : 1,
                    transition: 'opacity 200ms ease',
                    outline: 'none',
                  }}
                >
                  <g
                    className="constellation-orb-drift"
                    style={{
                      animation: `${node.driftClass} 5.4s ease-in-out ${node.driftDelay} infinite`,
                    }}
                  >
                    {/* Invisible enlarged mobile hit target (36px diameter) */}
                    <circle cx={node.x} cy={node.y} r={18} fill="transparent" />

                    {/* Luminous outer aura for encountered or selected orbs */}
                    {(isWarm || isSelected) && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius * 2.2}
                        fill={isCold ? 'url(#orb-halo-cold)' : 'url(#orb-halo-warm)'}
                      />
                    )}

                    {/* Crisp selection ring */}
                    {isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 4}
                        fill="none"
                        stroke={isCold ? 'var(--success-ink)' : 'var(--accent)'}
                        strokeWidth="1.2"
                      />
                    )}

                    {/* Floating 3D-shaded sphere */}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius}
                      fill={fill}
                    />
                  </g>
                </g>
              );
            })}
          </g>

          {/* Layer 4: Dynamic floating label for the focused node ONLY (zero clutter) */}
          {selectedNode && (
            <g style={{ pointerEvents: 'none' }}>
              <text
                x={selectedNode.x}
                y={
                  selectedNode.y < CY
                    ? selectedNode.y - selectedNode.radius - 9
                    : selectedNode.y + selectedNode.radius + 16
                }
                textAnchor="middle"
                fontFamily="var(--font-sans)"
                fontSize="11"
                fontWeight="600"
                fill="var(--text-primary)"
              >
                {selectedNode.cluster.name}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Interactive Inspector Sheet beneath the Constellation */}
      {selectedNode && selectedBucket && (
        <div
          style={{
            padding: '15px 16px',
            borderRadius: '14px',
            background: 'var(--bg-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '18px',
                  fontWeight: 500,
                }}
              >
                {selectedNode.cluster.name}
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {selectedNode.cluster.subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectCluster(null)}
              aria-label="Close territory detail"
              style={{ color: 'var(--text-muted)', padding: '2px' }}
            >
              <X size={15} strokeWidth={1.6} />
            </button>
          </div>

          {selectedBucket.warm.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {selectedBucket.warm.map((st) => {
                const lex = lexiconByWordId.get(st.wordId);
                return (
                  <span
                    key={st.wordId}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '8px',
                      fontSize: '13.5px',
                      fontFamily: 'var(--font-serif)',
                      background: st.coldProofed
                        ? 'var(--success-soft)'
                        : 'var(--bg-chip)',
                      color: st.coldProofed
                        ? 'var(--success-ink)'
                        : 'var(--text-primary)',
                    }}
                  >
                    {lex?.lemma ?? st.wordId}
                  </span>
                );
              })}
            </div>
          )}

          {connectedNodes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span
                style={{
                  fontSize: '11px',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                }}
              >
                Connected
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {connectedNodes.map((cn) => (
                  <button
                    key={cn.cluster.clusterId}
                    type="button"
                    onClick={() => onSelectCluster(cn.cluster.clusterId)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '8px',
                      background: 'var(--bg-page)',
                      fontSize: '12px',
                      color:
                        cn.warmCount > 0
                          ? 'var(--accent-ink)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {cn.cluster.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
