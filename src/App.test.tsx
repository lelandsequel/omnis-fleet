import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { createInitialFleet } from './data/southwestFleet';
import { CLAUDE_FLEET_TOOLS } from './engine/claudeTools';
import { runOmnisCommand, verifyReceiptChain } from './engine/omnisControl';
import { evaluateFleetRules, evaluateTruckWithPrism } from './engine/prismFleet';
import { advanceFleetTick, injectLiveIncident } from './engine/simulation';
import { computeAzConsultingModel } from './engine/azSafetyModel';

describe('OMNIS Fleet v2 — PRISM, Rule Gate, Live Sim, Claude Tools & Receipt Chain', () => {
  it('computes PRISM expected-loss relief savings and FSMA rule triggers for CM-418', () => {
    const fleet = createInitialFleet();
    const cm418 = fleet.find((t) => t.id === 'cm-418')!;
    const cm409 = fleet.find((t) => t.id === 'cm-409')!;

    const prism = evaluateTruckWithPrism(cm418)!;
    expect(prism.incidentKind).toBe('cold_chain');
    const rec = prism.options.find((o) => o.recommended)!;
    expect(rec.id).toBe('relief_transfer');
    expect(rec.expectedLossUsd).toBeLessThan(prism.expectedUnmitigatedLossUsd);

    const rules = evaluateFleetRules(cm418, cm409);
    expect(rules.find((r) => r.ruleId === 'FSMA-204-COLD')?.status).toBe('TRIGGERED');
    expect(rules.find((r) => r.ruleId === 'RELIEF-UNIT-SPEC')?.status).toBe('PASS');
  });

  it('advances live telemetry smoothly and drifts active cold-chain excursions upward', () => {
    const fleet = createInitialFleet();
    const before418 = fleet.find((t) => t.id === 'cm-418')!;
    const next = advanceFleetTick(fleet);
    const after418 = next.find((t) => t.id === 'cm-418')!;
    expect(after418.routeProgress).toBeGreaterThan(before418.routeProgress);
    expect(after418.reefer.chilledF).toBeGreaterThan(before418.reefer.chilledF);
    expect(after418.reefer.chilledHistoryF).toHaveLength(12);
  });

  it('chains tamper-proof receipts across Resolve All and injected CM-311 incidents', () => {
    const fleet = createInitialFleet();
    const genesis = '00000000000000000000000000000000';

    const allRes = runOmnisCommand('Resolve all active fleet exceptions', fleet, genesis);
    expect(allRes.receipts).toHaveLength(2);
    expect(verifyReceiptChain(allRes.receipts!)).toBe(true);
    expect(verifyReceiptChain([{ ...allRes.receipts![0], summary: 'tampered' }, allRes.receipts![1]])).toBe(false);

    const injected = injectLiveIncident(allRes.trucks);
    expect(injected.truckId).toBe('cm-311');
    const step3 = runOmnisCommand('Resolve CM-311', injected.trucks, allRes.receipts![1].hash);
    expect(step3.receipt).toBeDefined();
    expect(verifyReceiptChain([...allRes.receipts!, step3.receipt!])).toBe(true);
  });

  it('exposes 6 Anthropic Claude tool schemas and live UI resolution + tool traces', () => {
    expect(CLAUDE_FLEET_TOOLS).toHaveLength(6);
    render(<App />);
    expect(screen.getByRole('heading', { name: 'OMNIS FLEET' })).toBeTruthy();
    expect(window.OMNIS_FLEET?.getTools()).toHaveLength(6);

    // Resolve CM-418 via primary button
    fireEvent.click(screen.getByTestId('resolve-truck-cm-418'));
    expect(screen.getByText('All In Spec')).toBeTruthy();
    expect(screen.getByTestId('tool-trace-strip')).toBeTruthy();

    // Expand quiet shield-check receipt
    const receiptBtn = screen.getByRole('button', { name: /inspect verified receipt/i });
    fireEvent.click(receiptBtn);
    expect(screen.getByText(/FSMA-204-COLD/i)).toBeTruthy();

    // Open Claude Tools modal
    fireEvent.click(screen.getByRole('button', { name: /Claude Tools/i }));
    expect(screen.getByText('Claude + OMNIS Fleet Bridge')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Trigger Watch OMNIS Run demo banner
    fireEvent.click(screen.getByTestId('watch-demo-btn'));
    expect(screen.getByTestId('demo-banner')).toBeTruthy();

    // Switch to My Accounts (Sales Director view)
    fireEvent.click(screen.getByRole('button', { name: 'My Accounts' }));
    expect(screen.getByText("Terrible's Convenience Group")).toBeTruthy();

    // Switch to AZ Safety & OT consulting view, inspect calculator, then resolve live AZ risks
    fireEvent.click(screen.getByRole('button', { name: /AZ Safety & OT/i }));
    expect(screen.getByText('Safety, Overtime & Turnover')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Live AZ Safety/i }));
    fireEvent.click(screen.getByRole('button', { name: /Resolve AZ Risks/i }));
    expect(screen.getByText('AZ-01 All Clear')).toBeTruthy();
  });

  it('computes PRISM Arizona Safety, Overtime & Turnover optimization with positive net ROI', () => {
    const res = computeAzConsultingModel({
      fleetSize: 60,
      currentBaseHourly: 28,
      avgWeeklyHours: 54,
      currentTurnoverPct: 62,
      avgSafetyClaimUsd: 26_000,
    });
    expect(res.recommendedBaseHourly).toBeGreaterThanOrEqual(30.5);
    expect(res.recommendedBonusPool).toBeGreaterThanOrEqual(6_000);
    expect(res.projectedTurnoverPct).toBeLessThan(40);
    expect(res.netAnnualSavings).toBeGreaterThan(0);
    expect(res.claimsAvoidedPerYear).toBeGreaterThan(5);
  });
});
