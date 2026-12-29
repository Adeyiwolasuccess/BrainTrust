import type { CSSProperties } from 'react';

export interface BurstEvent {
  id: number;
  color?: string;
}

const PARTICLES = [
  { tx: -92, ty: -58, rot: -140, size: 7, shape: 'circle' },
  { tx: -68, ty: -92, rot: -80, size: 6, shape: 'square' },
  { tx: -34, ty: -108, rot: 45, size: 8, shape: 'circle' },
  { tx: 0, ty: -115, rot: 120, size: 6, shape: 'square' },
  { tx: 36, ty: -104, rot: 190, size: 8, shape: 'circle' },
  { tx: 72, ty: -86, rot: 95, size: 6, shape: 'square' },
  { tx: 96, ty: -52, rot: 210, size: 7, shape: 'circle' },
  { tx: -108, ty: -16, rot: -195, size: 6, shape: 'square' },
  { tx: 108, ty: -12, rot: 155, size: 6, shape: 'square' },
  { tx: -76, ty: 24, rot: -90, size: 6, shape: 'circle' },
  { tx: 78, ty: 26, rot: 110, size: 6, shape: 'circle' },
  { tx: -38, ty: -54, rot: -60, size: 5, shape: 'square' },
  { tx: 42, ty: -56, rot: 70, size: 5, shape: 'square' },
  { tx: 8, ty: -72, rot: 140, size: 6, shape: 'circle' },
] as const;

const PALETTE = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];

export function CelebrationBurst({ burst }: { burst: BurstEvent | null }) {
  if (!burst) return null;

  return (
    <div
      key={burst.id}
      className="fixed top-[26vh] left-1/2 -translate-x-1/2 z-[70] pointer-events-none"
      aria-hidden="true"
    >
      {PARTICLES.map((p, idx) => {
        const bg = idx % 3 === 0 && burst.color ? burst.color : PALETTE[idx % PALETTE.length];
        const style: CSSProperties = {
          width: p.size,
          height: p.size,
          backgroundColor: bg,
          borderRadius: p.shape === 'circle' ? '999px' : '2px',
          ['--tx' as string]: `${p.tx}px`,
          ['--ty' as string]: `${p.ty}px`,
          ['--rot' as string]: `${p.rot}deg`,
        };
        return <span key={idx} className="bt-spark absolute block" style={style} />;
      })}
    </div>
  );
}
