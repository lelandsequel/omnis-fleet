/**
 * Core-Mark Arizona (AZ-01 Phoenix / Tolleson) — Safety, Overtime & Turnover
 * Deterministic PRISM Consulting Model + Live Intervention Engine.
 */

export interface AzConsultingInputs {
  fleetSize: number;           // e.g. 60 CDL-A drivers
  currentBaseHourly: number;   // e.g. $28.00/hr
  avgWeeklyHours: number;      // e.g. 54 hrs/wk (14 hrs OT)
  currentTurnoverPct: number;  // e.g. 62% annual turnover
  avgSafetyClaimUsd: number;   // e.g. $26,000 avg preventable backing/crash/WC claim
}

export interface AzConsultingResult {
  currentAnnualCompPerDriver: number;
  currentAnnualCostTotal: number;
  currentTurnoverCostTotal: number;
  currentSafetyClaimCostTotal: number;
  currentOtPremiumTotal: number;

  recommendedBaseHourly: number;
  recommendedBonusPool: number; // Non-OT: Safety + AZ Summer + 12-Mo Tenure
  recommendedTargetHours: number;
  recommendedAnnualCompPerDriver: number;

  projectedTurnoverPct: number;
  projectedAnnualCostTotal: number;
  projectedTurnoverCostTotal: number;
  projectedSafetyClaimCostTotal: number;
  projectedOtPremiumTotal: number;

  netAnnualSavings: number;
  rookiesAvoidedPerYear: number;
  claimsAvoidedPerYear: number;
  otHoursCutPerYear: number;
}

export interface AzSafetyUnit {
  id: string;
  driver: string;
  tenureDays: number;
  corridor: string;
  weeklyHours: number;
  cabHeatF: number;
  harshEventsToday: number;
  nextStop: string;
  backingRisk: 'HIGH' | 'MODERATE' | 'LOW';
  status: 'critical' | 'warning' | 'protected';
  exposedLiabilityUsd: number;
  recommendedAction: string;
  expectedSavedUsd: number;
  otHoursSaved: number;
  resolvedNote?: string;
  receiptId?: string;
}

const WEEKS_PER_YEAR = 50;
const PAYROLL_BURDEN = 0.24; // FICA, FUTA/SUTA, workers-comp base, benefits
const REPLACEMENT_COST_PER_HIRE = 19_000; // Foodservice 100% touch-freight CDL-A

function straightTimeEquivHours(weeklyHours: number): number {
  const reg = Math.min(40, weeklyHours);
  const ot = Math.max(0, weeklyHours - 40);
  return (reg + 1.5 * ot) * WEEKS_PER_YEAR;
}

function otPremiumOnly(hourly: number, weeklyHours: number): number {
  const ot = Math.max(0, weeklyHours - 40);
  return ot * 0.5 * hourly * WEEKS_PER_YEAR * (1 + PAYROLL_BURDEN);
}

/**
 * Logistic retention curve calibrated to Phoenix/Tolleson touch-freight market
 * (McLane $80k-$95k, US Foods up to $105k, Sysco $78k-$110k, Shamrock ~$105k).
 */
function projectedChurn(
  totalComp: number,
  weeklyHours: number,
  baselineComp: number,
  baselineChurn: number,
  hasRetentionLock: boolean,
): number {
  const floor = 0.16;
  const sig = (c: number) => 1 / (1 + Math.exp((c - 86_000) / 6_200));
  const baseSig = Math.max(0.05, sig(baselineComp));
  const curSig = sig(totalComp);
  const span = Math.max(0.02, baselineChurn - floor);
  let churn = floor + span * (curSig / baseSig);
  // Reducing grueling >50h AZ heat overtime lowers burnout churn directly
  if (weeklyHours <= 48.5) {
    churn *= 0.84;
  } else if (weeklyHours < 50) {
    churn *= 0.90;
  }
  if (hasRetentionLock) {
    churn *= 0.86; // Quarterly safety + May-Sept heat + 12-mo milestone stickiness
  }
  return Math.max(0.14, Math.min(0.92, churn));
}

export function computeAzConsultingModel(inputs: AzConsultingInputs): AzConsultingResult {
  const n = Math.max(10, Math.round(inputs.fleetSize));
  const curChurn = Math.max(0.15, Math.min(0.95, inputs.currentTurnoverPct / 100));

  const curComp = inputs.currentBaseHourly * straightTimeEquivHours(inputs.avgWeeklyHours);
  const curPayroll = curComp * (1 + PAYROLL_BURDEN) * n;
  const curOtPrem = otPremiumOnly(inputs.currentBaseHourly, inputs.avgWeeklyHours) * n;

  // Rookies (<12 mo) experience ~2.4x preventable backing/crash/WC frequency; overtime >50h amplifies fatigue risk
  const fatigueMultiplier = 1 + Math.max(0, inputs.avgWeeklyHours - 46) * 0.045;
  const rookieClaimProb = 0.42 * fatigueMultiplier; // avg probability a rookie generates a preventable claim in yr 1
  const tenuredClaimProb = 0.14 * fatigueMultiplier;

  const curRookies = curChurn * n;
  const curTenured = Math.max(0, n - curRookies);
  const curTurnoverCost = curRookies * REPLACEMENT_COST_PER_HIRE;
  const curClaimsCount = curRookies * rookieClaimProb + curTenured * tenuredClaimProb;
  const curSafetyCost = curClaimsCount * inputs.avgSafetyClaimUsd;
  const curTotal = curPayroll + curTurnoverCost + curSafetyCost;

  // PRISM sweeps optimal AZ base ($30-$34/hr) + non-OT Safety/Summer/Tenure pool ($6,000-$7,500)
  // paired with OMNIS route rebalancing capping average weekly hours to <= 48h/wk (cuts 5-6h burnout OT).
  const targetHours = Math.max(44, Math.min(48, inputs.avgWeeklyHours - 5.5));
  const newFatigueMult = 1 + Math.max(0, targetHours - 46) * 0.045;
  // OMNIS real-time safety gates + quarterly zero-incident bonus cut preventable incident probability by 38%
  const governedRookieClaimProb = 0.42 * newFatigueMult * 0.62;
  const governedTenuredClaimProb = 0.14 * newFatigueMult * 0.65;

  let best: {
    total: number;
    baseHr: number;
    bonus: number;
    comp: number;
    churn: number;
    turnoverCost: number;
    safetyCost: number;
    claimsCount: number;
    otPrem: number;
  } | null = null;

  const minCompetitiveComp = Math.max(90_000, curComp + 3_000);
  for (const baseHr of [31.0, 31.5, 32.0, 32.5, 33.0, 33.5, 34.0]) {
    for (const bonus of [6_000, 6_500, 7_000, 7_500]) {
      const comp = baseHr * straightTimeEquivHours(targetHours) + bonus;
      // Ensure driver take-home improves meaningfully vs Tolleson competitors ($90k+ band)
      if (comp < minCompetitiveComp && baseHr < 34.0) continue;
      const churn = projectedChurn(comp, targetHours, curComp, curChurn, true);
      const payroll = comp * (1 + PAYROLL_BURDEN) * n;
      const rookies = churn * n;
      const tenured = Math.max(0, n - rookies);
      const turnoverCost = rookies * REPLACEMENT_COST_PER_HIRE;
      const claimsCount =
        rookies * governedRookieClaimProb + tenured * governedTenuredClaimProb;
      const safetyCost = claimsCount * inputs.avgSafetyClaimUsd;
      const total = payroll + turnoverCost + safetyCost;
      const otPrem = otPremiumOnly(baseHr, targetHours) * n;

      if (!best || total < best.total) {
        best = {
          total,
          baseHr,
          bonus,
          comp,
          churn,
          turnoverCost,
          safetyCost,
          claimsCount,
          otPrem,
        };
      }
    }
  }

  const chosen = best!;
  const rookiesAvoided = Math.max(0, curRookies - chosen.churn * n);
  const claimsAvoided = Math.max(0, curClaimsCount - chosen.claimsCount);
  const otHoursCut = Math.max(0, (inputs.avgWeeklyHours - targetHours) * WEEKS_PER_YEAR * n);

  return {
    currentAnnualCompPerDriver: Math.round(curComp),
    currentAnnualCostTotal: Math.round(curTotal),
    currentTurnoverCostTotal: Math.round(curTurnoverCost),
    currentSafetyClaimCostTotal: Math.round(curSafetyCost),
    currentOtPremiumTotal: Math.round(curOtPrem),

    recommendedBaseHourly: chosen.baseHr,
    recommendedBonusPool: chosen.bonus,
    recommendedTargetHours: Number(targetHours.toFixed(1)),
    recommendedAnnualCompPerDriver: Math.round(chosen.comp),

    projectedTurnoverPct: Math.round(chosen.churn * 100),
    projectedAnnualCostTotal: Math.round(chosen.total),
    projectedTurnoverCostTotal: Math.round(chosen.turnoverCost),
    projectedSafetyClaimCostTotal: Math.round(chosen.safetyCost),
    projectedOtPremiumTotal: Math.round(chosen.otPrem),

    netAnnualSavings: Math.round(curTotal - chosen.total),
    rookiesAvoidedPerYear: Math.round(rookiesAvoided),
    claimsAvoidedPerYear: Number(claimsAvoided.toFixed(1)),
    otHoursCutPerYear: Math.round(otHoursCut),
  };
}

export const INITIAL_AZ_UNITS: AzSafetyUnit[] = [
  {
    id: 'AZ-114',
    driver: 'J. Morales (52d Tenure · Rookie)',
    tenureDays: 52,
    corridor: 'I-10 West / Tolleson → Central Phoenix',
    weeklyHours: 54.5,
    cabHeatF: 113,
    harshEventsToday: 3,
    nextStop: 'Circle K #2741 — Tight Alley Backing Dock',
    backingRisk: 'HIGH',
    status: 'critical',
    exposedLiabilityUsd: 64_200,
    recommendedAction:
      'Trigger 15m AZ heat cool-down + reassign 2 tight-lot backing stops to tenured relief unit AZ-102 (38.2h, zero OT)',
    expectedSavedUsd: 62_020,
    otHoursSaved: 4.5,
  },
  {
    id: 'AZ-208',
    driver: 'R. Alvarez (2.4y Tenure · Senior)',
    tenureDays: 880,
    corridor: 'Loop 101 North / Scottsdale → Tempe',
    weeklyHours: 49.8,
    cabHeatF: 109,
    harshEventsToday: 1,
    nextStop: 'QuikTrip #418 — Rural Rd (DOT HOS 10h 25m)',
    backingRisk: 'MODERATE',
    status: 'warning',
    exposedLiabilityUsd: 18_600,
    recommendedAction:
      'Re-balance final 2 dry-goods drops to under-40h float unit AZ-119 — eliminates DOT-HOS-11HR breach & 3.5h punitive OT',
    expectedSavedUsd: 17_400,
    otHoursSaved: 3.5,
  },
  {
    id: 'AZ-102',
    driver: 'D. Brooks (4.1y Tenure · Relief Lead)',
    tenureDays: 1495,
    corridor: 'Tolleson DC Standby · I-10 / Loop 202',
    weeklyHours: 38.2,
    cabHeatF: 98,
    harshEventsToday: 0,
    nextStop: 'Ready for tight-lot backing intercept',
    backingRisk: 'LOW',
    status: 'protected',
    exposedLiabilityUsd: 0,
    recommendedAction: 'On spec · Zero OT · Eligible for relief transfer',
    expectedSavedUsd: 0,
    otHoursSaved: 0,
  },
  {
    id: 'AZ-119',
    driver: 'M. Chavez (1.8y Tenure · Float)',
    tenureDays: 655,
    corridor: 'US-60 / Mesa East Corridor',
    weeklyHours: 36.4,
    cabHeatF: 101,
    harshEventsToday: 0,
    nextStop: 'Ready for OT-cap dry-stop rebalance',
    backingRisk: 'LOW',
    status: 'protected',
    exposedLiabilityUsd: 0,
    recommendedAction: 'On spec · Zero OT · Eligible for route rebalance',
    expectedSavedUsd: 0,
    otHoursSaved: 0,
  },
];

export const MARKET_BENCHMARKS = [
  {
    carrier: 'Core-Mark (Current Est.)',
    phoenix: '$70k–$80k/yr (~$27–$32/hr)',
    vegas: '$72k–$77k+/yr ($27–$34/hr)',
    note: 'Below Tolleson touch-freight rivals -> rookie churn',
  },
  {
    carrier: 'McLane (Touch-Freight)',
    phoenix: '$80k–$95k+ (up to $100k)',
    vegas: '$80k–$100k+ (component)',
    note: 'Direct C-store talent competitor',
  },
  {
    carrier: 'US Foods (Touch-Freight)',
    phoenix: '$33.03/hr start -> up to $105k',
    vegas: '$27–$34+/hr (top $46.50/hr)',
    note: 'Component pay + ~$7.5k sign-on',
  },
  {
    carrier: 'Sysco (Touch-Freight)',
    phoenix: '$30–$33+/hr ($78k–$110k+)',
    vegas: '$30–$36+/hr ($1.5k–$2.1k/wk)',
    note: 'Heavy OT + strong senior retention',
  },
  {
    carrier: 'Shamrock Foods (AZ)',
    phoenix: '~$105k official avg',
    vegas: 'Phoenix primary hub',
    note: 'Major Tolleson/Phoenix driver magnet',
  },
  {
    carrier: 'BLS SOC 53-3032 (All CDL)',
    phoenix: '$28.75 med / $33.03 75th (2.5% tax)',
    vegas: '$29.16 med / $35.09 75th (0% tax)',
    note: 'Includes no-touch freight (misleads HR)',
  },
];
