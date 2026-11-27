import type { ReeferTelemetry } from '../types/fleet';

interface ReeferSparklineProps {
  reefer: ReeferTelemetry;
}

/**
 * Crisp 30-minute chilled compartment sparkline with FSMA 41 F dashed threshold hairline.
 */
export function ReeferSparkline({ reefer }: ReeferSparklineProps) {
  const values = reefer.chilledHistoryF.length >= 2 ? reefer.chilledHistoryF : [reefer.chilledF, reefer.chilledF];
  const w = 280;
  const h = 58;
  const padX = 6;
  const padY = 8;
  const minVal = Math.min(33, ...values) - 0.5;
  const maxVal = Math.max(45.5, ...values) + 0.5;

  const sx = (idx: number) => padX + (idx / Math.max(1, values.length - 1)) * (w - padX * 2);
  const sy = (val: number) => h - padY - ((val - minVal) / Math.max(1e-6, maxVal - minVal)) * (h - padY * 2);

  const linePoints = values.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
  const areaPoints = `${sx(0).toFixed(1)},${h - padY} ${linePoints} ${sx(values.length - 1).toFixed(1)},${h - padY}`;
  const limitY = sy(reefer.chilledLimitF);
  const lastX = sx(values.length - 1);
  const lastY = sy(values[values.length - 1]);
  const isOver = reefer.chilledF > reefer.chilledLimitF;
  const stroke = isOver ? '#ef4444' : '#10b981';

  return (
    <div className="sparkline-card" aria-label="30-minute chilled compartment temperature trend">
      <div className="sparkline-head">
        <span className="tele-label">30-Min Chilled Curve</span>
        <span className={`sparkline-badge ${isOver ? 'crimson' : 'emerald'}`}>
          {isOver
            ? `+${reefer.chilledTrendFPer15m.toFixed(1)}°F / 15m · FSMA BREACH`
            : 'IN SPEC · STABLE'}
        </span>
      </div>
      <svg className="sparkline-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Chilled reefer temperature sparkline">
        <defs>
          <linearGradient id={`grad-${isOver ? 'red' : 'grn'}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          x2={w - padX}
          y1={limitY}
          y2={limitY}
          stroke="rgba(239, 68, 68, 0.55)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <text x={w - padX - 2} y={Math.max(10, limitY - 3)} textAnchor="end" fill="rgba(239,68,68,0.85)" fontSize="7.5" fontFamily="IBM Plex Mono, monospace">
          FSMA 41°F
        </text>
        <polygon points={areaPoints} fill={`url(#grad-${isOver ? 'red' : 'grn'})`} />
        <polyline points={linePoints} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={lastX} cy={lastY} r="3.4" fill={stroke} stroke="#000000" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
