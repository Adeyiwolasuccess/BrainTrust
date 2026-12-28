import {
  BarChart3,
  BookOpen,
  Code2,
  Compass,
  Cpu,
  Dumbbell,
  Flame,
  PenTool,
  Sparkles,
  Target,
} from 'lucide-react';

export function TrackIcon({ name, className = 'w-4 h-4', style }: { name: string; className?: string; style?: React.CSSProperties }) {
  switch (name) {
    case 'cpu':
      return <Cpu className={className} style={style} />;
    case 'bar-chart-3':
      return <BarChart3 className={className} style={style} />;
    case 'pen-tool':
      return <PenTool className={className} style={style} />;
    case 'code-2':
      return <Code2 className={className} style={style} />;
    case 'book-open':
      return <BookOpen className={className} style={style} />;
    case 'dumbbell':
      return <Dumbbell className={className} style={style} />;
    case 'target':
      return <Target className={className} style={style} />;
    case 'flame':
      return <Flame className={className} style={style} />;
    case 'sparkles':
      return <Sparkles className={className} style={style} />;
    default:
      return <Compass className={className} style={style} />;
  }
}
