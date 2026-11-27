import { evaluateTruckWithPrism } from '../engine/prismFleet';
import type { Truck } from '../types/fleet';
import { ReeferSparkline } from './ReeferSparkline';

interface TruckInspectorProps {
  truck: Truck;
  onExecuteCommand: (command: string) => void;
}

function formatHos(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

function statusLabel(status: Truck['status']): string {
  switch (status) {
    case 'temp_excursion':
      return 'Cold Excursion';
    case 'eta_risk':
      return 'ETA Risk';
    case 'resolved':
      return 'OMNIS Resolved';
    case 'standby':
      return 'Standby Relief';
    default:
      return 'On Schedule';
  }
}

export function TruckInspector({ truck, onExecuteCommand }: TruckInspectorProps) {
  const prism = evaluateTruckWithPrism(truck);
  const chilledAlert = truck.reefer.chilledF > truck.reefer.chilledLimitF;

  return (
    <section className="card inspector-card" aria-label={`Telemetry for ${truck.unitNumber}`}>
      <div className="card-head">
        <div>
          <span className="eyebrow">{truck.routeCode} · {truck.driverName}</span>
          <h2 className="card-title">{truck.unitNumber}</h2>
        </div>
        <span className={`pill status-${truck.status}`}>{statusLabel(truck.status)}</span>
      </div>

      {/* 3-zone reefer telemetry + DOT HOS */}
      <div className="telemetry-grid">
        <div className={`tele-box ${chilledAlert ? 'alert-crimson' : ''}`}>
          <span className="tele-label">Chilled Zone</span>
          <strong>{truck.reefer.chilledF.toFixed(1)}°F</strong>
          <span className="tele-sub">Limit {truck.reefer.chilledLimitF.toFixed(0)}°F</span>
        </div>
        <div className="tele-box">
          <span className="tele-label">Frozen Zone</span>
          <strong>{truck.reefer.frozenF.toFixed(1)}°F</strong>
          <span className="tele-sub">Limit {truck.reefer.frozenLimitF.toFixed(0)}°F</span>
        </div>
        <div className="tele-box">
          <span className="tele-label">DOT HOS</span>
          <strong>{formatHos(truck.hosRemainingMinutes)}</strong>
          <span className="tele-sub">{truck.speedMph} mph · {truck.lastPingSecAgo}s ping</span>
        </div>
      </div>

      <ReeferSparkline reefer={truck.reefer} />

      {/* Active Incident + PRISM Triage Callout */}
      {truck.activeIncident && prism && (
        <div className={`incident-box severity-${truck.activeIncident.severity}`} data-testid="active-incident-box">
          <div className="incident-head">
            <span className="incident-kicker">PRISM Risk Assessment</span>
            <span className="incident-exposure">${truck.activeIncident.exposureUsd.toLocaleString()} exposed</span>
          </div>
          <p className="incident-headline">{truck.activeIncident.headline}</p>
          <p className="incident-detail">{prism.recommendationSummary}</p>

          <div className="prism-options">
            {prism.options.map((opt) => (
              <div key={opt.id} className={`prism-opt ${opt.recommended ? 'recommended' : ''}`}>
                <div className="prism-opt-row">
                  <span className="prism-opt-title">{opt.label}</span>
                  <span className="prism-opt-loss">${opt.expectedLossUsd.toLocaleString()} exp. loss</span>
                </div>
                <span className="prism-opt-sub">{opt.slaProtectedPct}% SLA protected</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="primary-btn"
            data-testid={`resolve-truck-${truck.id}`}
            onClick={() =>
              onExecuteCommand(
                truck.activeIncident?.kind === 'cold_chain'
                  ? `Resolve cold-chain excursion on ${truck.unitNumber} with PRISM relief transfer`
                  : `Reroute ${truck.unitNumber} to protect VIP window and notify store manager`,
              )
            }
          >
            Execute OMNIS Resolution
          </button>
        </div>
      )}

      {/* Delivery Stop Manifest */}
      <div className="manifest-block">
        <div className="manifest-head">
          <span className="eyebrow">Stop Manifest</span>
          <span className="muted-mono">{truck.stops.length} stops</span>
        </div>
        {truck.stops.length === 0 ? (
          <p className="empty-copy">Pre-cooled relief trailer standing by near I-15 / Flamingo for immediate cold-chain intercept.</p>
        ) : (
          <div className="stop-list">
            {truck.stops.map((stop) => (
              <div key={stop.id} className={`stop-row stop-${stop.status}`}>
                <div className="stop-seq">{stop.sequence}</div>
                <div className="stop-body">
                  <div className="stop-top">
                    <strong>{stop.storeName}</strong>
                    <span className={`stop-tag stop-${stop.status}`}>{stop.status.replace('_', ' ')}</span>
                  </div>
                  <div className="stop-meta">
                    <span>Window {stop.windowStart}–{stop.windowEnd}</span>
                    <span>ETA {stop.eta}{stop.delayMinutes > 0 ? ` (+${stop.delayMinutes}m)` : ''}</span>
                    <span>${stop.loadValueUsd.toLocaleString()}</span>
                  </div>
                  {stop.notifiedManager && (
                    <p className="stop-notice">{stop.notifiedManager}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
