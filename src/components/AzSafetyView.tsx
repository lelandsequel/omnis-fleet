import { useMemo, useState } from 'react';
import {
  AzConsultingInputs,
  AzSafetyUnit,
  INITIAL_AZ_UNITS,
  MARKET_BENCHMARKS,
  computeAzConsultingModel,
} from '../engine/azSafetyModel';

type AzSubTab = 'calculator' | 'live' | 'market';

function fmtUsd(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export function AzSafetyView() {
  const [subTab, setSubTab] = useState<AzSubTab>('calculator');
  const [units, setUnits] = useState<AzSafetyUnit[]>(INITIAL_AZ_UNITS);
  const [inputs, setInputs] = useState<AzConsultingInputs>({
    fleetSize: 60,
    currentBaseHourly: 28.0,
    avgWeeklyHours: 54,
    currentTurnoverPct: 62,
    avgSafetyClaimUsd: 26_000,
  });

  const model = useMemo(() => computeAzConsultingModel(inputs), [inputs]);
  const focusUnits = units.filter((u) => u.id === 'AZ-114' || u.id === 'AZ-208');
  const activeAlerts = focusUnits.filter((u) => u.status !== 'protected').length;
  const protectedLiability = units
    .filter((u) => Boolean(u.receiptId))
    .reduce((acc, u) => acc + u.expectedSavedUsd, 0);

  function resolveUnit(id: string) {
    setUnits((prev) =>
      prev.map((u) => {
        if (u.id !== id || u.status === 'protected') return u;
        const hash = `az-rcpt-${Math.abs((id.charCodeAt(3) * 9973 + Date.now()) % 0xffffff)
          .toString(16)
          .padStart(6, '0')}`;
        return {
          ...u,
          status: 'protected',
          weeklyHours: Number(Math.max(40, u.weeklyHours - u.otHoursSaved).toFixed(1)),
          backingRisk: 'LOW',
          resolvedNote:
            u.id === 'AZ-114'
              ? '15m AZ heat cool-down logged; tight-lot Circle K stops transferred to tenured AZ-102 (zero OT). Ed25519 receipt sealed.'
              : 'Final 2 dry drops rebalanced to float unit AZ-119 (36.4h). DOT-HOS-11HR & OT breach eliminated. Receipt sealed.',
          receiptId: hash,
        };
      }),
    );
  }

  function resolveAllAz() {
    for (const u of focusUnits) {
      if (u.status !== 'protected') resolveUnit(u.id);
    }
  }

  function exportConsultingBrief() {
    const packet = {
      schema: 'forseti.omnis_fleet.az_consulting_brief.v1',
      generatedAt: new Date().toISOString(),
      division: 'Core-Mark Arizona (AZ-01 Phoenix / Tolleson)',
      consultingTriangle: ['Safety', 'Overtime', 'Turnover'],
      inputs,
      prismOptimization: model,
      phoenixVsVegasBenchmarks: MARKET_BENCHMARKS,
      liveAzInterventions: units.filter((u) => u.receiptId),
    };
    const blob = new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'core-mark-az-safety-ot-turnover-brief.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="az-shell">
      <div className="az-header-row">
        <div>
          <div className="eyebrow">AZ-01 PHOENIX / TOLLESON · CONSULTING CASE</div>
          <h2 className="az-title">Safety, Overtime &amp; Turnover</h2>
        </div>

        <div className="az-subtabs" role="tablist" aria-label="Arizona consulting sections">
          <button
            type="button"
            className={subTab === 'calculator' ? 'active' : ''}
            onClick={() => setSubTab('calculator')}
          >
            PRISM Calculator
          </button>
          <button
            type="button"
            className={subTab === 'live' ? 'active' : ''}
            onClick={() => setSubTab('live')}
          >
            Live AZ Safety {activeAlerts > 0 ? `(${activeAlerts})` : ''}
          </button>
          <button
            type="button"
            className={subTab === 'market' ? 'active' : ''}
            onClick={() => setSubTab('market')}
          >
            AZ vs. Vegas
          </button>
        </div>
      </div>

      {/* Single Quiet 3-Metric Executive Strip */}
      <div className="az-kpi-grid az-kpi-3">
        <div className="kpi-card">
          <span className="kpi-label">OPTIMAL AZ PACKAGE</span>
          <span className="kpi-value">
            ${model.recommendedBaseHourly.toFixed(2)}/hr + {fmtUsd(model.recommendedBonusPool)}
          </span>
          <span className="kpi-sub">
            {fmtUsd(model.recommendedAnnualCompPerDriver)}/yr at {model.recommendedTargetHours}h/wk
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">PROJECTED TURNOVER</span>
          <span className="kpi-value green">
            {inputs.currentTurnoverPct}% → {model.projectedTurnoverPct}%
          </span>
          <span className="kpi-sub">
            {model.rookiesAvoidedPerYear} fewer rookie hires/yr · {model.claimsAvoidedPerYear} claims avoided
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">PRISM NET AZ SAVINGS</span>
          <span className={`kpi-value ${model.netAnnualSavings >= 0 ? 'green' : 'amber'}`}>
            {fmtUsd(model.netAnnualSavings)}/yr
          </span>
          <span className="kpi-sub">
            {model.otHoursCutPerYear.toLocaleString()} burnout OT hrs cut ({inputs.fleetSize} drivers)
          </span>
        </div>
      </div>

      {/* SUB-TAB 1: PRISM CALCULATOR (DEFAULT — CLEAN SINGLE SCREEN) */}
      {subTab === 'calculator' && (
        <section className="az-calc-panel" aria-label="PRISM Arizona Pay, Overtime, and Turnover Optimizer">
          <div className="az-calc-grid">
            <div className="az-sliders">
              <label className="az-slider-row">
                <div className="az-slider-top">
                  <span>AZ Fleet Size</span>
                  <strong>{inputs.fleetSize} drivers</strong>
                </div>
                <input
                  type="range"
                  min={25}
                  max={150}
                  step={5}
                  value={inputs.fleetSize}
                  onChange={(e) => setInputs((p) => ({ ...p, fleetSize: Number(e.target.value) }))}
                />
              </label>

              <label className="az-slider-row">
                <div className="az-slider-top">
                  <span>Current AZ Base Rate</span>
                  <strong>${inputs.currentBaseHourly.toFixed(2)}/hr</strong>
                </div>
                <input
                  type="range"
                  min={26}
                  max={35}
                  step={0.5}
                  value={inputs.currentBaseHourly}
                  onChange={(e) =>
                    setInputs((p) => ({ ...p, currentBaseHourly: Number(e.target.value) }))
                  }
                />
              </label>

              <label className="az-slider-row">
                <div className="az-slider-top">
                  <span>Avg Weekly Hours (incl. OT)</span>
                  <strong>{inputs.avgWeeklyHours} hrs/wk</strong>
                </div>
                <input
                  type="range"
                  min={44}
                  max={60}
                  step={1}
                  value={inputs.avgWeeklyHours}
                  onChange={(e) =>
                    setInputs((p) => ({ ...p, avgWeeklyHours: Number(e.target.value) }))
                  }
                />
              </label>

              <label className="az-slider-row">
                <div className="az-slider-top">
                  <span>Trailing 12-Mo Turnover</span>
                  <strong>{inputs.currentTurnoverPct}%</strong>
                </div>
                <input
                  type="range"
                  min={25}
                  max={90}
                  step={1}
                  value={inputs.currentTurnoverPct}
                  onChange={(e) =>
                    setInputs((p) => ({ ...p, currentTurnoverPct: Number(e.target.value) }))
                  }
                />
              </label>

              <label className="az-slider-row">
                <div className="az-slider-top">
                  <span>Avg Preventable Claim</span>
                  <strong>{fmtUsd(inputs.avgSafetyClaimUsd)}</strong>
                </div>
                <input
                  type="range"
                  min={12000}
                  max={55000}
                  step={1000}
                  value={inputs.avgSafetyClaimUsd}
                  onChange={(e) =>
                    setInputs((p) => ({ ...p, avgSafetyClaimUsd: Number(e.target.value) }))
                  }
                />
              </label>
            </div>

            <div className="az-results">
              <div className="az-rec-card">
                <div className="eyebrow">HOW TO BREAK THE ARIZONA SPIRAL</div>
                <div className="az-rec-headline">
                  ${model.recommendedBaseHourly.toFixed(2)}/hr Base +{' '}
                  {fmtUsd(model.recommendedBonusPool)} Non-OT Pool
                </div>
                <ul className="az-pool-list">
                  <li>
                    <strong>Safety Bonus ($3k–$4k/yr):</strong> Quarterly payout only on zero preventable incidents.
                  </li>
                  <li>
                    <strong>AZ Summer Heat ($2k May–Sept):</strong> Stops 115°F walkouts without raising winter base.
                  </li>
                  <li>
                    <strong>12-Mo Tenure Lock ($1.5k–$2k):</strong> Replaces 90-day sign-on churn; OMNIS caps OT at {model.recommendedTargetHours}h/wk.
                  </li>
                </ul>
              </div>

              <div className="az-compare-grid">
                <div className="az-stat-box">
                  <span className="az-m-lbl">CURRENT ANNUAL COST</span>
                  <span className="az-big-val">{fmtUsd(model.currentAnnualCostTotal)}</span>
                  <span className="az-m-sub">
                    Turnover {fmtUsd(model.currentTurnoverCostTotal)} · Claims{' '}
                    {fmtUsd(model.currentSafetyClaimCostTotal)}
                  </span>
                </div>
                <div className="az-stat-box accent">
                  <span className="az-m-lbl">OMNIS + PRISM OPTIMAL</span>
                  <span className="az-big-val green">{fmtUsd(model.projectedAnnualCostTotal)}</span>
                  <span className="az-m-sub">
                    Turnover {fmtUsd(model.projectedTurnoverCostTotal)} · Claims{' '}
                    {fmtUsd(model.projectedSafetyClaimCostTotal)}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <a
                  href="./Core-Mark_Arizona_Consulting_Brief.pdf"
                  target="_blank"
                  rel="noopener"
                  className="ghost-btn"
                  style={{ textDecoration: 'none' }}
                >
                  Open 1-Page AZ Brief (PDF)
                </a>
                <button type="button" className="ghost-btn" onClick={exportConsultingBrief}>
                  Export Calibrated JSON
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-TAB 2: LIVE AZ SAFETY INTERVENTIONS (ONLY THE 2 ACTIVE ALERTS) */}
      {subTab === 'live' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="az-sub">
              Real-time out-of-process gates (DOT-HOS · 105°F Heat · Tight Backing Lots) · Liability Protected:{' '}
              <strong style={{ color: '#10b981' }}>{fmtUsd(protectedLiability)}</strong>
            </span>
            <div className="az-header-actions">
              <button type="button" className="ghost-btn" onClick={() => setUnits(INITIAL_AZ_UNITS)}>
                Reset
              </button>
              <button
                type="button"
                className="primary-btn compact"
                onClick={resolveAllAz}
                disabled={activeAlerts === 0}
              >
                {activeAlerts > 0 ? `Resolve AZ Risks (${activeAlerts})` : 'AZ-01 All Clear'}
              </button>
            </div>
          </div>

          <div className="az-unit-grid">
            {focusUnits.map((u) => (
              <article key={u.id} className={`az-unit-card ${u.status}`}>
                <div className="az-unit-top">
                  <div>
                    <div className="az-unit-id">{u.id}</div>
                    <div className="az-unit-driver">{u.driver}</div>
                  </div>
                  <span className={`az-badge ${u.status}`}>
                    {u.status === 'critical'
                      ? 'HIGH SAFETY + OT RISK'
                      : u.status === 'warning'
                        ? 'DOT HOS / OT RISK'
                        : 'PROTECTED'}
                  </span>
                </div>

                <div className="az-metrics-row">
                  <div>
                    <span className="az-m-lbl">WEEKLY HRS</span>
                    <span className={`az-m-val ${u.weeklyHours > 48 ? 'amber' : 'green'}`}>
                      {u.weeklyHours}h
                    </span>
                  </div>
                  <div>
                    <span className="az-m-lbl">AZ HEAT</span>
                    <span className={`az-m-val ${u.cabHeatF >= 108 ? 'red' : ''}`}>
                      {u.cabHeatF}°F
                    </span>
                  </div>
                  <div>
                    <span className="az-m-lbl">HARSH</span>
                    <span className={`az-m-val ${u.harshEventsToday >= 2 ? 'red' : ''}`}>
                      {u.harshEventsToday}
                    </span>
                  </div>
                  <div>
                    <span className="az-m-lbl">BACKING</span>
                    <span className={`az-m-val ${u.backingRisk === 'HIGH' ? 'red' : ''}`}>
                      {u.backingRisk}
                    </span>
                  </div>
                </div>

                <div className="az-unit-meta">
                  <div><strong>Next Stop:</strong> {u.nextStop}</div>
                </div>

                {u.status !== 'protected' ? (
                  <div className="az-action-box">
                    <div className="az-action-head">
                      <span>PRISM INTERVENTION</span>
                      <span className="amber">{fmtUsd(u.exposedLiabilityUsd)} risk · {u.otHoursSaved}h OT</span>
                    </div>
                    <p>{u.recommendedAction}</p>
                    <button
                      type="button"
                      className="primary-btn compact"
                      onClick={() => resolveUnit(u.id)}
                    >
                      Execute Safety Relief (Save {fmtUsd(u.expectedSavedUsd)})
                    </button>
                  </div>
                ) : (
                  <div className="az-resolved-box">
                    <div>{u.resolvedNote}</div>
                    {u.receiptId && (
                      <div className="az-receipt-pill">Verified Receipt · {u.receiptId}</div>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: PHOENIX VS LAS VEGAS MARKET BENCHMARKS */}
      {subTab === 'market' && (
        <section className="az-calc-panel" aria-label="Phoenix vs Las Vegas CDL Market Benchmarks">
          <div className="eyebrow">PHOENIX (2.5% TAX) VS. LAS VEGAS (0% TAX)</div>
          <h3 style={{ margin: '0.15rem 0 0.5rem' }}>Why Core-Mark AZ Loses Safe Drivers in Tolleson</h3>
          <div className="az-table-wrap">
            <table className="az-table">
              <thead>
                <tr>
                  <th>Carrier / Benchmark</th>
                  <th>Phoenix / Tolleson, AZ</th>
                  <th>Las Vegas / Henderson, NV</th>
                  <th>Retention Signal</th>
                </tr>
              </thead>
              <tbody>
                {MARKET_BENCHMARKS.map((row) => (
                  <tr key={row.carrier}>
                    <td><strong>{row.carrier}</strong></td>
                    <td>{row.phoenix}</td>
                    <td>{row.vegas}</td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
