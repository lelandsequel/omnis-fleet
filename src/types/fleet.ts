export type FleetView = 'command' | 'accounts' | 'az_safety' | 'control';

export type TruckStatus = 'on_time' | 'eta_risk' | 'temp_excursion' | 'resolved' | 'standby';

export type StopStatus = 'delivered' | 'en_route' | 'at_risk' | 'rerouted' | 'notified' | 'scheduled';

export interface GeoCoord {
  lat: number;
  lon: number;
}

export interface ReeferTelemetry {
  frozenF: number;
  chilledF: number;
  dryF: number;
  chilledLimitF: number;
  frozenLimitF: number;
  chilledTrendFPer15m: number;
  probeVerified: boolean;
  /** Recent chilled compartment readings (oldest -> newest) for live sparkline. */
  chilledHistoryF: number[];
}

export interface DeliveryStop {
  id: string;
  sequence: number;
  storeName: string;
  accountId: string;
  accountName: string;
  storeCode: string;
  address: string;
  coord: GeoCoord;
  windowStart: string;
  windowEnd: string;
  eta: string;
  delayMinutes: number;
  palletsFrozen: number;
  palletsChilled: number;
  palletsDry: number;
  loadValueUsd: number;
  slaPenaltyUsd: number;
  status: StopStatus;
  notifiedManager?: string;
}

export interface Truck {
  id: string;
  unitNumber: string;
  driverName: string;
  routeCode: string;
  division: string;
  dcOrigin: string;
  status: TruckStatus;
  coord: GeoCoord;
  /** Fractional progress along routePolyline [0..1] for live motion. */
  routeProgress: number;
  headingDeg: number;
  speedMph: number;
  hosRemainingMinutes: number;
  lastPingSecAgo: number;
  reefer: ReeferTelemetry;
  routePolyline: GeoCoord[];
  stops: DeliveryStop[];
  activeIncident?: {
    id: string;
    kind: 'cold_chain' | 'eta_slip';
    severity: 'critical' | 'warning';
    headline: string;
    detail: string;
    exposureUsd: number;
    recommendedActionId: string;
  };
}

export interface KeyAccount {
  id: string;
  name: string;
  tier: 'National Key' | 'Regional Flagship' | 'Growth';
  annualRevenueUsd: number;
  storesActiveToday: number;
  accountRep: string;
  primaryContact: string;
}

export interface PrismOption {
  id: string;
  label: string;
  summary: string;
  expectedLossUsd: number;
  worstCaseLossUsd: number;
  slaProtectedPct: number;
  recommended: boolean;
}

export interface PrismEvaluation {
  truckId: string;
  incidentKind: 'cold_chain' | 'eta_slip';
  probabilityOfBreach: number;
  expectedUnmitigatedLossUsd: number;
  voiProbeUsd: number;
  options: PrismOption[];
  recommendationSummary: string;
}

export interface RuleCheckResult {
  ruleId: string;
  label: string;
  status: 'PASS' | 'TRIGGERED' | 'BLOCKED';
  detail: string;
}

export interface ToolTraceStep {
  tool: string;
  args: string;
  result: string;
  status: 'ok' | 'alert';
}

export interface VerifiedReceipt {
  id: string;
  timestamp: string;
  actor: 'OMNIS + PRISM' | 'CLAUDE + OMNIS' | 'DISPATCH';
  actionType: string;
  truckId?: string;
  summary: string;
  rulesChecked: RuleCheckResult[];
  expectedSavingsUsd: number;
  prevHash: string;
  hash: string;
  payloadDigest: string;
}

export interface CommandEntry {
  id: string;
  timestamp: string;
  role: 'operator' | 'omnis';
  text: string;
  prism?: PrismEvaluation;
  toolTrace?: ToolTraceStep[];
  receiptId?: string;
  actionTaken?: string;
  customerNotice?: {
    recipient: string;
    channel: string;
    message: string;
  };
}
