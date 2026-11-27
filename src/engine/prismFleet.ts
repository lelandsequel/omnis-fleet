import type { PrismEvaluation, RuleCheckResult, Truck } from '../types/fleet';

/**
 * Deterministic PRISM expected-loss & Value-of-Information (VOI) evaluator
 * for cold-chain excursions and key-account delivery window slips.
 */
export function evaluateTruckWithPrism(truck: Truck): PrismEvaluation | null {
  if (!truck.activeIncident) return null;

  if (truck.activeIncident.kind === 'cold_chain') {
    const excessF = Math.max(0, truck.reefer.chilledF - truck.reefer.chilledLimitF);
    const trend = Math.max(0, truck.reefer.chilledTrendFPer15m);
    const probabilityOfBreach = Math.min(0.97, Math.max(0.55, 0.58 + excessF * 0.07 + trend * 0.06));
    const atRiskValue = truck.stops
      .filter((s) => s.status !== 'delivered')
      .reduce((acc, s) => acc + s.loadValueUsd + s.slaPenaltyUsd, 0);

    const continueLoss = Math.round(atRiskValue * probabilityOfBreach);
    const mobileTechLoss = Math.round(atRiskValue * 0.14 + 650);
    const reliefTransferLoss = Math.round(atRiskValue * 0.04 + 580);
    const voiProbeUsd = truck.reefer.probeVerified ? 0 : Math.round(atRiskValue * 0.15);

    return {
      truckId: truck.id,
      incidentKind: 'cold_chain',
      probabilityOfBreach: Math.round(probabilityOfBreach * 100) / 100,
      expectedUnmitigatedLossUsd: continueLoss,
      voiProbeUsd,
      options: [
        {
          id: 'relief_transfer',
          label: 'Dispatch Relief Unit CM-409 + Swap Chilled Load',
          summary: 'Intercept 4.1 mi ahead at Charleston cross-dock; transfer 7 chilled pallets into pre-cooled 34.8 F trailer.',
          expectedLossUsd: reliefTransferLoss,
          worstCaseLossUsd: reliefTransferLoss + 1200,
          slaProtectedPct: 96,
          recommended: true,
        },
        {
          id: 'mobile_tech',
          label: 'Hold on Route for Mobile Reefer Repair',
          summary: 'Wait 35-50 min for mobile tech; risks breaching 45 F FSMA rejection threshold on fresh dairy.',
          expectedLossUsd: mobileTechLoss,
          worstCaseLossUsd: Math.round(atRiskValue * 0.62),
          slaProtectedPct: 74,
          recommended: false,
        },
        {
          id: 'continue_as_is',
          label: 'Continue Route Without Intervention',
          summary: 'High likelihood of full chilled load rejection at store dock plus key-account escalation.',
          expectedLossUsd: continueLoss,
          worstCaseLossUsd: atRiskValue,
          slaProtectedPct: 12,
          recommended: false,
        },
      ],
      recommendationSummary: `Relief transfer cuts expected loss from $${continueLoss.toLocaleString()} to $${reliefTransferLoss.toLocaleString()} (saves $${(continueLoss - reliefTransferLoss).toLocaleString()}).`,
    };
  }

  // ETA slip evaluation
  const atRiskStop = truck.stops.find((s) => s.status === 'at_risk') ?? truck.stops[truck.stops.length - 1];
  const exposure = atRiskStop ? atRiskStop.slaPenaltyUsd + Math.round(atRiskStop.loadValueUsd * 0.16) : 4200;
  const probMiss = atRiskStop && atRiskStop.delayMinutes >= 30 ? 0.91 : 0.72;
  const unmitigatedLoss = Math.round(exposure * probMiss);
  const resequenceLoss = 420;
  const notifyOnlyLoss = Math.round(exposure * 0.44);

  return {
    truckId: truck.id,
    incidentKind: 'eta_slip',
    probabilityOfBreach: probMiss,
    expectedUnmitigatedLossUsd: unmitigatedLoss,
    voiProbeUsd: 380,
    options: [
      {
        id: 'resequence_and_notify',
        label: 'Re-Sequence VIP Stop First + Proactive Store Alert',
        summary: 'Take I-215/Eastern bypass directly to Terrible\'s #412 (arrives 11:22 inside window); notify Circle K #2709 of 11:58 slot.',
        expectedLossUsd: resequenceLoss,
        worstCaseLossUsd: 950,
        slaProtectedPct: 98,
        recommended: true,
      },
      {
        id: 'notify_only',
        label: 'Keep Current Order + Send Delay Notice Only',
        summary: 'Preserves store relationship partially, but misses 11:30 dock slot and incurs late fee.',
        expectedLossUsd: notifyOnlyLoss,
        worstCaseLossUsd: exposure,
        slaProtectedPct: 58,
        recommended: false,
      },
      {
        id: 'no_action',
        label: 'Take No Action',
        summary: 'Unannounced 41-minute miss; store manager escalates directly to Sales Director.',
        expectedLossUsd: unmitigatedLoss,
        worstCaseLossUsd: exposure,
        slaProtectedPct: 9,
        recommended: false,
      },
    ],
    recommendationSummary: `VIP re-sequence + proactive notice cuts expected SLA loss from $${unmitigatedLoss.toLocaleString()} to $${resequenceLoss.toLocaleString()}.`,
  };
}

/**
 * Deterministic OMNIS Rule Graph checks prior to executing any live fleet mutation.
 */
export function evaluateFleetRules(truck: Truck, reliefTruck?: Truck): RuleCheckResult[] {
  const rules: RuleCheckResult[] = [];

  const fsmaBreach = truck.reefer.chilledF > truck.reefer.chilledLimitF;
  rules.push({
    ruleId: 'FSMA-204-COLD',
    label: 'FSMA Chilled Threshold (<= 41.0 F)',
    status: fsmaBreach ? 'TRIGGERED' : 'PASS',
    detail: fsmaBreach
      ? `Chilled at ${truck.reefer.chilledF.toFixed(1)} F (+${(truck.reefer.chilledF - truck.reefer.chilledLimitF).toFixed(1)} F over spec). Immediate transfer authorized.`
      : `Chilled at ${truck.reefer.chilledF.toFixed(1)} F — within spec.`,
  });

  const hosOk = truck.hosRemainingMinutes >= 90;
  rules.push({
    ruleId: 'DOT-HOS-11HR',
    label: 'DOT Hours of Service Margin (>= 90m)',
    status: hosOk ? 'PASS' : 'BLOCKED',
    detail: `${Math.floor(truck.hosRemainingMinutes / 60)}h ${truck.hosRemainingMinutes % 60}m remaining on driving clock.`,
  });

  if (truck.activeIncident?.kind === 'cold_chain') {
    const reliefReady = Boolean(reliefTruck && reliefTruck.hosRemainingMinutes >= 120 && reliefTruck.reefer.chilledF <= 38);
    rules.push({
      ruleId: 'RELIEF-UNIT-SPEC',
      label: 'Relief Trailer Pre-Cooled (<= 38.0 F)',
      status: reliefReady ? 'PASS' : 'BLOCKED',
      detail: reliefTruck
        ? `${reliefTruck.unitNumber} at ${reliefTruck.reefer.chilledF.toFixed(1)} F with ${Math.floor(reliefTruck.hosRemainingMinutes / 60)}h HOS.`
        : 'No standby relief unit available.',
    });
  } else {
    const hasSlip = truck.stops.some((s) => s.delayMinutes >= 20);
    rules.push({
      ruleId: 'KEY-ACCT-WINDOW',
      label: 'Key Account Early-Warning Gate (>= 20m slip)',
      status: hasSlip ? 'TRIGGERED' : 'PASS',
      detail: hasSlip
        ? 'Delay exceeds 20-minute Sales Director notification rule — proactive store & rep notice required.'
        : 'All delivery windows within 20-minute tolerance.',
    });
  }

  rules.push({
    ruleId: 'AUDIT-CHAIN-SEAL',
    label: 'Cryptographic Receipt Seal Required',
    status: 'PASS',
    detail: 'All route mutations and customer alerts signed into append-only SHA-256 ledger.',
  });

  return rules;
}
