import type { KeyAccount, Truck } from '../types/fleet';

interface AccountsViewProps {
  accounts: KeyAccount[];
  trucks: Truck[];
  onInspectTruck: (truckId: string) => void;
  onExecuteCommand: (command: string) => void;
}

export function AccountsView({ accounts, trucks, onInspectTruck, onExecuteCommand }: AccountsViewProps) {
  return (
    <section className="accounts-section" aria-label="Sales Director Key Accounts in Transit">
      <div className="section-banner">
        <div>
          <span className="eyebrow">Sales Director View · Proactive Customer Protection</span>
          <h2 className="card-title">My Accounts in Transit</h2>
          <p className="muted-copy">
            Identify window slips and cold-chain excursions before the store manager calls Sales. One tap runs PRISM triage and dispatches proactive store alerts.
          </p>
        </div>
      </div>

      <div className="account-grid">
        {accounts.map((account) => {
          const accountStops = trucks.flatMap((truck) =>
            truck.stops
              .filter((stop) => stop.accountId === account.id)
              .map((stop) => ({ truck, stop })),
          );
          const atRisk = accountStops.filter((item) => item.stop.status === 'at_risk');
          const resolved = accountStops.filter((item) => item.stop.status === 'rerouted' || item.stop.status === 'notified');
          const inFlightValue = accountStops.reduce((sum, item) => sum + item.stop.loadValueUsd, 0);

          return (
            <article key={account.id} className={`card account-card ${atRisk.length > 0 ? 'has-risk' : ''}`}>
              <div className="card-head">
                <div>
                  <span className="eyebrow">{account.tier} · Rep {account.accountRep}</span>
                  <h3 className="account-name">{account.name}</h3>
                </div>
                <span className={`pill ${atRisk.length > 0 ? 'status-temp_excursion' : 'status-on_time'}`}>
                  {atRisk.length > 0 ? `${atRisk.length} At Risk` : resolved.length > 0 ? 'Protected' : 'On Time'}
                </span>
              </div>

              <div className="account-metrics">
                <div>
                  <span className="tele-label">Annual Volume</span>
                  <strong>${(account.annualRevenueUsd / 1_000_000).toFixed(1)}M</strong>
                </div>
                <div>
                  <span className="tele-label">In Transit Today</span>
                  <strong>${inFlightValue.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="tele-label">Key Contact</span>
                  <strong className="contact-val">{account.primaryContact}</strong>
                </div>
              </div>

              <div className="account-stops">
                {accountStops.map(({ truck, stop }) => (
                  <div key={stop.id} className={`acct-stop-row stop-${stop.status}`}>
                    <div className="acct-stop-info">
                      <strong>{stop.storeName}</strong>
                      <span>
                        {truck.unitNumber} · Window {stop.windowStart}–{stop.windowEnd} · ETA {stop.eta}
                        {stop.delayMinutes > 0 ? ` (+${stop.delayMinutes}m)` : ''}
                      </span>
                      {stop.notifiedManager && <p className="stop-notice">{stop.notifiedManager}</p>}
                    </div>
                    <div className="acct-stop-actions">
                      <button type="button" className="ghost-btn" onClick={() => onInspectTruck(truck.id)}>
                        Track
                      </button>
                      {stop.status === 'at_risk' && (
                        <button
                          type="button"
                          className="primary-btn compact"
                          onClick={() =>
                            onExecuteCommand(
                              truck.activeIncident?.kind === 'cold_chain'
                                ? `Resolve cold-chain on ${truck.unitNumber}`
                                : `Reroute ${truck.unitNumber} for ${stop.storeName}`,
                            )
                          }
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
