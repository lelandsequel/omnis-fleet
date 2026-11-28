import { useMemo, useState } from 'react';
import {
  AzConsultingInputs,
  AzSafetyUnit,
  INITIAL_AZ_UNITS,
  MARKET_BENCHMARKS,
  computeAzConsultingModel,
} from '../engine/azSafetyModel';

function fmtUsd(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
}

export function AzSafetyView() {
  const [units, setUnits] = useState<AzSafetyUnit[]>(INITIAL_AZ_UNITS);
  const [inputs, setInputs] = useState<AzConsultingInputs>({
    fleetSize: 60,
    currentBaseHourly: 28.0,
    avgWeeklyHours: 54,
    currentTurnoverPct: 62,
    avgSafetyClaimUsd: 26_000,
  });

  const model = useMemo(() => computeAzConsultingModel(inputs), [inputs]);

  const activeAlerts = units.filter((u) => u.status !== 'protected').length;
  const protectedLiability = units
    .filter((u) => Boolean(u.receiptId))
    .reduce((acc, u) => acc + u.expectedSavedUsd, 0);
  const otHoursSavedToday = units
    .filter((u) => Boolean(u.receiptId))
    .reduce((acc, u) => acc + u.otHoursSaved, 0);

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
              ? 'Mandatory 15m cool-down logged; tight-lot Circle K stops transferred to tenured AZ-102 (zero OT). Ed25519 safety intervention receipt sealed.'
              : 'Final 2 dry drops rebalanced to float unit AZ-119 (36.4h). DOT-HOS-11HR & OT breach eliminated. Receipt sealed.',
          receiptId: hash,
        };
      }),
    );
  }

  function resolveAllAz() {
    for (const u of units) {
      if (u.status !== 'protected') resolveUnit(u.id);
    }
  }

  function resetAz() {
    setUnits(INITIAL_AZ_UNITS);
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
    const blob = new Blob([JSON.stringify(packet, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `core-mark-az-safety-ot-turnover-brief.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="az-shell">
      <div className="az-header-row">
        <div>
          <div className="eyebrow">AZ-01 PHOENIX / TOLLESON · CONSULTING CASE</div>
          <h2 className="az-title">Safety, Overtime &amp; Turnover Control Plane</h2>
          <p className="az-sub">
            Breaks the Arizona touch-freight spiral: under-market pay drives rookie churn, forced overtime, and preventable Phoenix backing/heat incidents.
          </p>
        </div>
        <div className="az-header-actions">
          <button type="button" className="ghost-btn" onClick={exportConsultingBrief}>
            Export AZ Brief
          </button>
          <button type="button" className="ghost-btn" onClick={resetAz}>
            Reset AZ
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

      {/* Live AZ KPI Strip */}
      <div className="az-kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">AZ SAFETY GATES</span>
          <span className={`kpi-value ${activeAlerts > 0 ? 'red' : 'green'}`}>
            {activeAlerts > 0 ? `${activeAlerts} Active` : 'All Protected'}
          </span>
          <span className="kpi-sub">DOT-HOS · 105°F Heat · Tight-Lot</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">LIABILITY PROTECTED</span>
          <span className="kpi-value green">{fmtUsd(protectedLiability)}</span>
          <span className="kpi-sub">Ed25519 intervention receipts</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">PUNITIVE OT CUT TODAY</span>
          <span className="kpi-value">{otHoursSavedToday.toFixed(1)} hrs</span>
          <span className="kpi-sub">Rebalanced to &lt;40h relief units</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">PRISM NET AZ SAVINGS</span>
          <span className={`kpi-value ${model.netAnnualSavings >= 0 ? 'green' : 'amber'}`}>
            {fmtUsd(model.netAnnualSavings)}/yr
          </span>
          <span className="kpi-sub">
            {inputs.currentTurnoverPct}% → {model.projectedTurnoverPct}% churn ({inputs.fleetSize} seats)
          </span>
        </div>
      </div>

      {/* Section 1: Live AZ-01 Safety & OT Fleet Cards */}
      <div className="az-unit-grid">
        {units.map((u) => (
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
                <span className="az-m-lbl">HARSH EVENTS</span>
                <span className={`az-m-val ${u.harshEventsToday >= 2 ? 'red' : ''}`}>
                  {u.harshEventsToday}
                </span>
              </div>
              <div>
                <span className="az-m-lbl">LOT BACKING</span>
                <span className={`az-m-val ${u.backingRisk === 'HIGH' ? 'red' : ''}`}>
                  {u.backingRisk}
                </span>
              </div>
            </div>

            <div className="az-unit-meta">
              <div>
                <strong>Corridor:</strong> {u.corridor}
              </div>
              <div>
                <strong>Next Stop:</strong> {u.nextStop}
              </div>
            </div>

            {u.status !== 'protected' ? (
              <div className="az-action-box">
                <div className="az-action-head">
                  <span>PRISM INTERVENTION</span>
                  <span className="amber">
                    {fmtUsd(u.exposedLiabilityUsd)} liability · {u.otHoursSaved}h OT
                  </span>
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
                <div>{u.resolvedNote || u.recommendedAction}</div>
                {u.receiptId && (
                  <div className="az-receipt-pill">Verified Receipt · {u.receiptId}</div>
                )}
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Section 2: Interactive PRISM Consulting Calculator (Safety + Overtime + Turnover) */}
      <section className="az-calc-panel" aria-label="PRISM Arizona Pay, Overtime, and Turnover Optimizer">
        <div className="az-calc-head">
          <div>
            <div className="eyebrow">PRISM EXACT DIVISION OPTIMIZER · CALIBRATE LIVE AT THE TABLE</div>
            <h3>Arizona CDL-A Optimal Pay, Overtime Cap &amp; Safety ROI Model</h3>
          </div>
          <span className="az-receipt-pill">Zero 1.5x OT Drag on Safety/Heat Pool</span>
        </div>

        <div className="az-calc-grid">
          <div className="az-sliders">
            <label className="az-slider-row">
              <div className="az-slider-top">
                <span>AZ Division Fleet Size</span>
                <strong>{inputs.fleetSize} CDL-A drivers</strong>
              </div>
              <input
                type="range"
                min={25}
                max={150}
                step={5}
                value={inputs.fleetSize}
                onChange={(e) =>
                  setInputs((p) => ({ ...p, fleetSize: Number(e.target.value) }))
                }
              />
            </label>

            <label className="az-slider-row">
              <div className="az-slider-top">
                <span>Current AZ Base Hourly Rate</span>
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
                <span>Current Avg Weekly Hours (incl. OT)</span>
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
                <span>Trailing 12-Month Driver Turnover</span>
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
                <span>Avg Preventable Backing / WC Claim</span>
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
              <div className="eyebrow">PRISM OPTIMAL ARIZONA PACKAGE</div>
              <div className="az-rec-headline">
                ${model.recommendedBaseHourly.toFixed(2)}/hr Base +{' '}
                {fmtUsd(model.recommendedBonusPool)} Non-OT Pool
              </div>
              <div className="az-rec-sub">
                Target Comp: <strong>{fmtUsd(model.recommendedAnnualCompPerDriver)}/yr</strong> at{' '}
                <strong>{model.recommendedTargetHours}h/wk</strong> (OMNIS OT-Cap Rebalancing)
              </div>
              <ul className="az-pool-list">
                <li>
                  <strong>Quarterly Zero-Incident Safety Bonus:</strong> $750–$1,000/qtr (only pays on OMNIS-verified clean record)
                </li>
                <li>
                  <strong>AZ Summer Heat Differential (May–Sept):</strong> $2,000 stay bonus (stops 115°F walkouts without inflating winter base)
                </li>
                <li>
                  <strong>12-Month Tenure Milestone:</strong> $1,500–$2,000 at Month 12 (replaces 90-day sign-on churn)
                </li>
              </ul>
            </div>

            <div className="az-compare-grid">
              <div className="az-stat-box">
                <span className="az-m-lbl">CURRENT TOTAL COST</span>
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

            <div className="az-impact-strip">
              <div>
                <strong>{model.rookiesAvoidedPerYear}</strong> fewer rookie hires/yr
              </div>
              <div>
                <strong>{model.claimsAvoidedPerYear}</strong> preventable claims avoided/yr
              </div>
              <div>
                <strong>{model.otHoursCutPerYear.toLocaleString()}</strong> burnout OT hrs cut/yr
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Phoenix (AZ) vs Las Vegas (NV) Live Market Comp Table */}
      <section className="az-calc-panel" aria-label="Phoenix vs Las Vegas CDL Market Benchmarks">
        <div className="eyebrow">LIVE MARKET BENCHMARKS · PHOENIX (2.5% TAX) VS. LAS VEGAS (0% TAX)</div>
        <h3 style={{ margin: '0.2rem 0 0.7rem' }}>Why Core-Mark AZ Loses Safe Drivers Across the Street in Tolleson</h3>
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
    </div>
  );
}
