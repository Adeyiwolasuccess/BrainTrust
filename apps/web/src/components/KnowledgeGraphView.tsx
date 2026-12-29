import { useMemo, useRef, useState } from 'react';
import type { NoteGraphNode, NoteGraphResponse, Track } from '@braintrust/shared';
import { Minus, Plus, RotateCcw } from 'lucide-react';

interface LayoutNode extends NoteGraphNode {
  x: number;
  y: number;
}

const WIDTH = 960;
const HEIGHT = 560;

/**
 * Deterministic SVG force-directed graph layout (no jitter, runs 90 synchronous relaxation steps).
 */
function computeLayout(graph: NoteGraphResponse): LayoutNode[] {
  const n = graph.nodes.length;
  if (n === 0) return [];

  const nodes: LayoutNode[] = graph.nodes.map((node, idx) => {
    const angle = (idx / Math.max(1, n)) * Math.PI * 2;
    const radius = Math.min(WIDTH, HEIGHT) * 0.34;
    return {
      ...node,
      x: WIDTH / 2 + Math.cos(angle) * radius * (0.75 + (idx % 3) * 0.14),
      y: HEIGHT / 2 + Math.sin(angle) * radius * (0.75 + ((idx + 1) % 3) * 0.14),
    };
  });

  const idxById = new Map(nodes.map((node, idx) => [node.id, idx]));
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);

  for (let iter = 0; iter < 90; iter += 1) {
    const cooling = 1 - iter / 100;

    // Pairwise repulsion
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = nodes[i]!.x - nodes[j]!.x;
        const dy = nodes[i]!.y - nodes[j]!.y;
        const distSq = Math.max(64, dx * dx + dy * dy);
        const force = (3600 / distSq) * cooling;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        vx[i] = vx[i]! + fx;
        vy[i] = vy[i]! + fy;
        vx[j] = vx[j]! - fx;
        vy[j] = vy[j]! - fy;
      }
    }

    // Spring attraction along edges
    for (const edge of graph.edges) {
      const si = idxById.get(edge.sourceId);
      const ti = idxById.get(edge.targetId);
      if (si === undefined || ti === undefined) continue;
      const dx = nodes[ti]!.x - nodes[si]!.x;
      const dy = nodes[ti]!.y - nodes[si]!.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const ideal = 145;
      const force = (dist - ideal) * 0.045 * cooling;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      vx[si] = vx[si]! + fx;
      vy[si] = vy[si]! + fy;
      vx[ti] = vx[ti]! - fx;
      vy[ti] = vy[ti]! - fy;
    }

    // Mild gravity toward center
    for (let i = 0; i < n; i += 1) {
      vx[i] = (vx[i]! + (WIDTH / 2 - nodes[i]!.x) * 0.018 * cooling) * 0.82;
      vy[i] = (vy[i]! + (HEIGHT / 2 - nodes[i]!.y) * 0.018 * cooling) * 0.82;
      nodes[i]!.x = Math.max(70, Math.min(WIDTH - 70, nodes[i]!.x + vx[i]!));
      nodes[i]!.y = Math.max(60, Math.min(HEIGHT - 60, nodes[i]!.y + vy[i]!));
    }
  }

  return nodes;
}

export function KnowledgeGraphView({
  graph,
  tracks,
  onSelectNote,
  onCreateNote,
}: {
  graph: NoteGraphResponse;
  tracks: Track[];
  onSelectNote: (noteId: string) => void;
  onCreateNote: (title: string) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  const layout = useMemo(() => computeLayout(graph), [graph]);
  const nodeById = useMemo(() => new Map(layout.map((n) => [n.id, n])), [layout]);

  const connectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!hoveredId) return set;
    set.add(hoveredId);
    for (const e of graph.edges) {
      if (e.sourceId === hoveredId) set.add(e.targetId);
      if (e.targetId === hoveredId) set.add(e.sourceId);
    }
    return set;
  }, [hoveredId, graph.edges]);

  if (layout.length === 0) {
    return (
      <div className="bt-card p-10 text-center text-sm text-[var(--bt-text-muted)]">
        No notes yet — create notes and connect them with <code className="font-mono">[[wikilinks]]</code> to see your graph.
      </div>
    );
  }

  return (
    <div className="bt-card overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-[var(--bt-text)]">
            {graph.nodes.filter((n) => n.type !== 'unresolved').length} notes · {graph.edges.length} links
          </span>
          {tracks.slice(0, 6).map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--bt-text-muted)]">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
              {t.name}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--bt-text-faint)]">
            <span className="w-2.5 h-2.5 rounded-full border border-dashed border-[var(--bt-text-faint)]" />
            Click dashed node to create
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
            className="bt-btn bt-btn-ghost p-1.5"
            title="Zoom out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))}
            className="bt-btn bt-btn-ghost p-1.5"
            title="Zoom in"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
            className="bt-btn bt-btn-ghost p-1.5"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div
        className="relative bg-[var(--bt-bg)] select-none overflow-hidden cursor-grab active:cursor-grabbing"
        style={{ height: '540px' }}
        onMouseDown={(e) => {
          dragRef.current = { startX: e.clientX, startY: e.clientY, ox: pan.x, oy: pan.y };
        }}
        onMouseMove={(e) => {
          if (!dragRef.current) return;
          setPan({
            x: dragRef.current.ox + (e.clientX - dragRef.current.startX),
            y: dragRef.current.oy + (e.clientY - dragRef.current.startY),
          });
        }}
        onMouseUp={() => { dragRef.current = null; }}
        onMouseLeave={() => { dragRef.current = null; setHoveredId(null); }}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full h-full">
          <g transform={`translate(${WIDTH / 2 + pan.x}, ${HEIGHT / 2 + pan.y}) scale(${zoom}) translate(${-WIDTH / 2}, ${-HEIGHT / 2})`}>
            {graph.edges.map((e, i) => {
              const s = nodeById.get(e.sourceId);
              const t = nodeById.get(e.targetId);
              if (!s || !t) return null;
              const highlighted = hoveredId !== null && (e.sourceId === hoveredId || e.targetId === hoveredId);
              const dimmed = hoveredId !== null && !highlighted;
              return (
                <line
                  key={`${e.sourceId}-${e.targetId}-${i}`}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={highlighted ? 'var(--bt-accent)' : 'var(--bt-border-strong)'}
                  strokeWidth={highlighted ? 2.2 : 1.3}
                  strokeDasharray={e.resolved ? undefined : '5 4'}
                  opacity={dimmed ? 0.16 : highlighted ? 0.95 : 0.6}
                />
              );
            })}

            {layout.map((node) => {
              const isGhost = node.type === 'unresolved';
              const radius = isGhost ? 10 : Math.min(24, 11 + node.degree * 2.4);
              const fill = isGhost ? 'transparent' : (node.color ?? 'var(--bt-accent)');
              const dimmed = hoveredId !== null && !connectedIds.has(node.id);
              const shortTitle = node.title.length > 26 ? `${node.title.slice(0, 25)}…` : node.title;
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  opacity={dimmed ? 0.24 : 1}
                  className="cursor-pointer transition-opacity duration-150"
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (isGhost) onCreateNote(node.title);
                    else onSelectNote(node.id);
                  }}
                >
                  <circle
                    r={radius}
                    fill={fill}
                    stroke={isGhost ? 'var(--bt-text-faint)' : (hoveredId === node.id ? 'var(--bt-text)' : 'var(--bt-surface)')}
                    strokeWidth={hoveredId === node.id ? 2.5 : 2}
                    strokeDasharray={isGhost ? '4 3' : undefined}
                  />
                  <text
                    y={radius + 15}
                    textAnchor="middle"
                    fontSize={11.5}
                    fontWeight={node.pinned || hoveredId === node.id ? 700 : 500}
                    fill={isGhost ? 'var(--bt-text-faint)' : 'var(--bt-text)'}
                  >
                    {shortTitle}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
