import { DISTRIBUTION_CENTER, METRO_HIGHWAYS } from '../data/southwestFleet';
import type { GeoCoord, Truck, TruckStatus } from '../types/fleet';

interface FleetMapProps {
  trucks: Truck[];
  selectedTruckId: string;
  onSelectTruck: (truckId: string) => void;
}

// Las Vegas Valley bounding box
const MIN_LAT = 35.965;
const MAX_LAT = 36.305;
const MIN_LON = -115.355;
const MAX_LON = -114.945;
const VIEW_W = 640;
const VIEW_H = 420;

function project(coord: GeoCoord): [number, number] {
  const x = ((coord.lon - MIN_LON) / (MAX_LON - MIN_LON)) * VIEW_W;
  const y = ((MAX_LAT - coord.lat) / (MAX_LAT - MIN_LAT)) * VIEW_H;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function statusStroke(status: TruckStatus): string {
  switch (status) {
    case 'temp_excursion':
      return '#ef4444';
    case 'eta_risk':
      return '#f59e0b';
    case 'resolved':
    case 'on_time':
      return '#10b981';
    default:
      return '#71717a';
  }
}

export function FleetMap({ trucks, selectedTruckId, onSelectTruck }: FleetMapProps) {
  const selected = trucks.find((t) => t.id === selectedTruckId) ?? trucks[0];
  const [dcX, dcY] = project(DISTRIBUTION_CENTER.coord);

  return (
    <section className="card map-card" aria-label="Southwest Division Live Fleet Map">
      <div className="card-head">
        <div>
          <span className="eyebrow">SW-04 · Las Vegas Valley Corridor</span>
          <h2 className="card-title">Live Fleet Telemetry</h2>
        </div>
        <div className="map-legend">
          <span><i className="dot emerald" />On Spec</span>
          <span><i className="dot amber" />ETA Risk</span>
          <span><i className="dot crimson" />Cold Alert</span>
        </div>
      </div>

      <svg
        className="fleet-map-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="Live distribution trucks and highway routes across Las Vegas Valley"
      >
        <rect width={VIEW_W} height={VIEW_H} fill="#08080a" rx="12" />

        {/* Subtle precision coordinate grid */}
        <g stroke="rgba(255,255,255,0.035)" strokeWidth="1">
          {[80, 160, 240, 320, 400, 480, 560].map((x) => (
            <line key={`vx-${x}`} x1={x} x2={x} y1={0} y2={VIEW_H} />
          ))}
          {[70, 140, 210, 280, 350].map((y) => (
            <line key={`hy-${y}`} x1={0} x2={VIEW_W} y1={y} y2={y} />
          ))}
        </g>

        {/* Metro highways */}
        {METRO_HIGHWAYS.map((hw) => {
          const pts = hw.points.map((p) => project(p).join(',')).join(' ');
          const mid = project(hw.points[Math.floor(hw.points.length / 2)]);
          return (
            <g key={hw.id}>
              <polyline points={pts} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <text x={mid[0] + 6} y={mid[1] - 5} fill="rgba(255,255,255,0.24)" fontSize="9" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                {hw.label}
              </text>
            </g>
          );
        })}

        {/* Non-selected truck routes */}
        {trucks
          .filter((t) => t.id !== selected.id && t.routePolyline.length > 1)
          .map((t) => (
            <polyline
              key={`rt-${t.id}`}
              points={t.routePolyline.map((p) => project(p).join(',')).join(' ')}
              fill="none"
              stroke={statusStroke(t.status)}
              strokeOpacity="0.22"
              strokeWidth="1.6"
              strokeDasharray="4 4"
            />
          ))}

        {/* Selected truck highlighted route & stops */}
        {selected.routePolyline.length > 1 && (
          <polyline
            points={selected.routePolyline.map((p) => project(p).join(',')).join(' ')}
            fill="none"
            stroke={statusStroke(selected.status)}
            strokeOpacity="0.88"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {selected.stops.map((stop) => {
          const [sx, sy] = project(stop.coord);
          const stopColor =
            stop.status === 'at_risk'
              ? '#ef4444'
              : stop.status === 'delivered'
                ? '#52525b'
                : stop.status === 'rerouted' || stop.status === 'notified'
                  ? '#10b981'
                  : '#e4e4e7';
          return (
            <g key={stop.id} transform={`translate(${sx} ${sy})`}>
              <circle r="7.5" fill="#09090b" stroke={stopColor} strokeWidth="1.6" />
              <text y="3" textAnchor="middle" fill="#f4f5f6" fontSize="8.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">
                {stop.sequence}
              </text>
            </g>
          );
        })}

        {/* Henderson Distribution Center */}
        <g transform={`translate(${dcX} ${dcY})`}>
          <rect x="-8" y="-8" width="16" height="16" rx="3" fill="#18181b" stroke="#e4e4e7" strokeWidth="1.4" />
          <text y="3" textAnchor="middle" fill="#f4f5f6" fontSize="8" fontFamily="IBM Plex Mono, monospace" fontWeight="700">
            DC
          </text>
          <text x="12" y="3" fill="#a1a1aa" fontSize="9" fontFamily="IBM Plex Mono, monospace">
            SW-04 HENDERSON
          </text>
        </g>

        {/* Active trucks */}
        {trucks.map((truck) => {
          const [tx, ty] = project(truck.coord);
          const color = statusStroke(truck.status);
          const isSelected = truck.id === selected.id;
          return (
            <g
              key={truck.id}
              data-testid={`map-truck-${truck.id}`}
              transform={`translate(${tx} ${ty})`}
              className="map-truck-node"
              onClick={() => onSelectTruck(truck.id)}
            >
              {isSelected && <circle r="18" fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1" strokeDasharray="3 3" />}
              <circle r="9.5" fill="#09090b" stroke={color} strokeWidth={isSelected ? '2.5' : '1.8'} />
              <circle r="3.4" fill={color} />
              <g transform="translate(13 -4)">
                <rect x="-3" y="-9" width="54" height="15" rx="4" fill="rgba(9,9,11,0.88)" stroke={isSelected ? color : 'rgba(255,255,255,0.12)'} strokeWidth="0.9" />
                <text x="3" y="2" fill="#f4f5f6" fontSize="9" fontFamily="IBM Plex Mono, monospace" fontWeight="700">
                  {truck.unitNumber}
                </text>
              </g>
            </g>
          );
        })}
      </svg>

      {/* Quick fleet roster strip */}
      <div className="fleet-strip" role="tablist" aria-label="Select active truck">
        {trucks.map((truck) => (
          <button
            key={truck.id}
            type="button"
            role="tab"
            aria-selected={truck.id === selected.id}
            className={`fleet-chip ${truck.id === selected.id ? 'active' : ''} status-${truck.status}`}
            onClick={() => onSelectTruck(truck.id)}
          >
            <span className="fleet-chip-id">
              <i className={`dot-inline ${truck.status}`} />
              {truck.unitNumber}
            </span>
            <span className="fleet-chip-meta">
              {truck.reefer.chilledF.toFixed(1)}°F · {truck.speedMph} mph
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
