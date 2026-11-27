import type { CommandEntry, ToolTraceStep, Truck, VerifiedReceipt } from '../types/fleet';
import { evaluateFleetRules, evaluateTruckWithPrism } from './prismFleet';

function syncDigestHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const seg = (n: number) => n.toString(16).padStart(8, '0');
  const h3 = Math.imul(h1 ^ (h2 >>> 13), 0xc2b2ae35) >>> 0;
  const h4 = Math.imul(h2 ^ (h1 >>> 15), 0x27d4eb2f) >>> 0;
  return `${seg(h1)}${seg(h2)}${seg(h3)}${seg(h4)}`;
}

export function createReceipt(params: {
  actor: VerifiedReceipt['actor'];
  actionType: string;
  truckId?: string;
  summary: string;
  rulesChecked: VerifiedReceipt['rulesChecked'];
  expectedSavingsUsd: number;
  prevHash: string;
}): VerifiedReceipt {
  const timestamp = new Date().toISOString();
  const payloadDigest = syncDigestHex(
    JSON.stringify({
      actor: params.actor,
      actionType: params.actionType,
      truckId: params.truckId ?? null,
      summary: params.summary,
      rules: params.rulesChecked.map((r) => `${r.ruleId}:${r.status}`),
      savings: params.expectedSavingsUsd,
    }),
  );
  const hash = syncDigestHex(`${params.prevHash}|${timestamp}|${payloadDigest}`);
  return {
    id: `rcpt-${hash.slice(0, 8)}`,
    timestamp,
    actor: params.actor,
    actionType: params.actionType,
    truckId: params.truckId,
    summary: params.summary,
    rulesChecked: params.rulesChecked,
    expectedSavingsUsd: params.expectedSavingsUsd,
    prevHash: params.prevHash,
    hash,
    payloadDigest,
  };
}

export function verifyReceiptChain(receipts: VerifiedReceipt[]): boolean {
  let expectedPrev = '00000000000000000000000000000000';
  for (const r of receipts) {
    if (r.prevHash !== expectedPrev) return false;
    const expectedPayloadDigest = syncDigestHex(
      JSON.stringify({
        actor: r.actor,
        actionType: r.actionType,
        truckId: r.truckId ?? null,
        summary: r.summary,
        rules: r.rulesChecked.map((rule) => `${rule.ruleId}:${rule.status}`),
        savings: r.expectedSavingsUsd,
      }),
    );
    if (expectedPayloadDigest !== r.payloadDigest) return false;
    const recomputed = syncDigestHex(`${r.prevHash}|${r.timestamp}|${expectedPayloadDigest}`);
    if (recomputed !== r.hash) return false;
    expectedPrev = r.hash;
  }
  return true;
}

export interface ExecutionOutcome {
  trucks: Truck[];
  receipt?: VerifiedReceipt;
  receipts?: VerifiedReceipt[];
  entry: CommandEntry;
  selectedTruckId?: string;
}

function resolveSingleIncident(
  target: Truck,
  trucks: Truck[],
  lastReceiptHash: string,
  actor: VerifiedReceipt['actor'],
): ExecutionOutcome {
  const now = new Date().toISOString();
  const relief = trucks.find((t) => t.id === 'cm-409');
  const prism = evaluateTruckWithPrism(target)!;
  const rules = evaluateFleetRules(target, relief);
  const recommended = prism.options.find((o) => o.recommended) ?? prism.options[0];
  const savings = Math.max(0, prism.expectedUnmitigatedLossUsd - recommended.expectedLossUsd);

  if (target.activeIncident?.kind === 'cold_chain') {
    const affectedStores = target.stops.filter((s) => s.status === 'at_risk').map((s) => s.storeName);
    const updatedTrucks = trucks.map((t) => {
      if (t.id === target.id) {
        return {
          ...t,
          status: 'resolved' as const,
          activeIncident: undefined,
          reefer: {
            ...t.reefer,
            chilledF: 36.2,
            chilledTrendFPer15m: -0.4,
            probeVerified: true,
            chilledHistoryF: [...t.reefer.chilledHistoryF.slice(-10), 38.4, 36.2],
          },
          stops: t.stops.map((s) =>
            s.status === 'at_risk'
              ? {
                  ...s,
                  status: 'notified' as const,
                  notifiedManager: 'Chilled pallets transferred to CM-409 (34.8 F); on-time delivery confirmed.',
                }
              : s,
          ),
        };
      }
      if (t.id === 'cm-409') {
        return {
          ...t,
          status: 'on_time' as const,
          speedMph: 52,
          routeProgress: 0.48,
          coord: { lat: target.coord.lat + 0.008, lon: target.coord.lon - 0.014 },
          routePolyline: [
            { lat: 36.092, lon: -115.205 },
            target.coord,
            ...target.stops.filter((s) => s.status === 'at_risk').map((s) => s.coord),
          ],
        };
      }
      return t;
    });

    const receipt = createReceipt({
      actor,
      actionType: 'COLD_CHAIN_RELIEF_DISPATCH',
      truckId: target.id,
      summary: `Dispatched pre-cooled relief unit CM-409 to intercept ${target.unitNumber}; protected $${target.activeIncident.exposureUsd.toLocaleString()} chilled load for ${affectedStores.join(' & ')}.`,
      rulesChecked: rules,
      expectedSavingsUsd: savings,
      prevHash: lastReceiptHash,
    });

    const toolTrace: ToolTraceStep[] = [
      {
        tool: 'fleet_inspect_truck',
        args: target.id,
        result: `chilled=${target.reefer.chilledF.toFixed(1)}°F (+${(target.reefer.chilledF - target.reefer.chilledLimitF).toFixed(1)}°F over FSMA)`,
        status: 'alert',
      },
      {
        tool: 'prism_evaluate_incident',
        args: target.id,
        result: `relief_transfer saves $${savings.toLocaleString()} (96% SLA)`,
        status: 'ok',
      },
      {
        tool: 'omnis_check_rules',
        args: target.id,
        result: `${rules.filter((r) => r.status !== 'BLOCKED').length}/${rules.length} gates cleared`,
        status: 'ok',
      },
      {
        tool: 'fleet_execute_resolution',
        args: `${target.id} -> relief_transfer`,
        result: `CM-409 dispatched · receipt ${receipt.id}`,
        status: 'ok',
      },
    ];

    return {
      trucks: updatedTrucks,
      receipt,
      selectedTruckId: target.id,
      entry: {
        id: `cmd-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
        timestamp: now,
        role: 'omnis',
        text: `PRISM triage executed on ${target.unitNumber}. Dispatched pre-cooled relief unit CM-409 (34.8 F) to intercept ahead of stop, preserving $${target.activeIncident.exposureUsd.toLocaleString()} in fresh goods and avoiding an estimated $${savings.toLocaleString()} loss. Proactive notices sent to ${affectedStores.join(' and ')}.`,
        prism,
        toolTrace,
        receiptId: receipt.id,
        actionTaken: `Relief CM-409 dispatched · ${affectedStores.length} stores protected`,
        customerNotice: {
          recipient: `${affectedStores[0] ?? 'Store Manager'} & Regional Account Rep`,
          channel: 'Track My Order Portal + SMS',
          message: `Core-Mark OMNIS Update: Your chilled fresh order on ${target.unitNumber} is transferring to standby unit CM-409 (verified 34.8 F). Delivery remains inside your scheduled dock window.`,
        },
      },
    };
  }

  // ETA slip re-sequence / bypass
  const updatedTrucks = trucks.map((t) => {
    if (t.id !== target.id) return t;
    let nextStops = t.stops.map((s) =>
      s.status === 'at_risk'
        ? {
            ...s,
            delayMinutes: 0,
            eta: s.windowEnd === '11:30' ? '11:22' : s.windowStart,
            status: 'rerouted' as const,
            notifiedManager: `Bypass route active — delivery protected inside ${s.windowEnd} window.`,
          }
        : s,
    );
    let nextPoly = t.routePolyline;

    if (t.id === 'cm-204' && t.stops.length >= 3) {
      const reordered = [...t.stops];
      const s2 = {
        ...reordered[2],
        sequence: 2,
        eta: '11:22',
        delayMinutes: 0,
        status: 'rerouted' as const,
        notifiedManager: 'VIP window protected via Eastern Ave bypass (new ETA 11:22).',
      };
      const s3 = {
        ...reordered[1],
        sequence: 3,
        eta: '11:58',
        delayMinutes: 0,
        status: 'notified' as const,
        notifiedManager: 'Updated arrival 11:58 — still inside 12:30 dock window.',
      };
      nextStops = [reordered[0], s2, s3];
      nextPoly = [
        { lat: 36.0485, lon: -115.0365 },
        { lat: 36.065, lon: -115.178 },
        { lat: 36.112, lon: -115.178 },
        { lat: 36.135, lon: -115.134 },
        { lat: 36.166, lon: -115.131 },
        { lat: 36.144, lon: -115.184 },
      ];
    }

    return {
      ...t,
      status: 'resolved' as const,
      speedMph: 44,
      routeProgress: 0.68,
      coord: t.id === 'cm-204' ? { lat: 36.135, lon: -115.134 } : t.coord,
      activeIncident: undefined,
      routePolyline: nextPoly,
      stops: nextStops,
    };
  });

  const vipStop = target.stops.find((s) => s.status === 'at_risk') ?? target.stops[target.stops.length - 1];
  const receipt = createReceipt({
    actor,
    actionType: 'VIP_STOP_RESEQUENCE_AND_NOTIFY',
    truckId: target.id,
    summary: `Re-sequenced ${target.unitNumber} off congested corridor; protected ${vipStop?.storeName ?? 'key store'} inside dock window and alerted account lead.`,
    rulesChecked: rules,
    expectedSavingsUsd: savings,
    prevHash: lastReceiptHash,
  });

  const toolTrace: ToolTraceStep[] = [
    {
      tool: 'fleet_inspect_truck',
      args: target.id,
      result: `${vipStop?.storeCode ?? 'STOP'} slip +${vipStop?.delayMinutes ?? 30}m`,
      status: 'alert',
    },
    {
      tool: 'prism_evaluate_incident',
      args: target.id,
      result: `resequence_and_notify saves $${savings.toLocaleString()} (98% SLA)`,
      status: 'ok',
    },
    {
      tool: 'omnis_check_rules',
      args: target.id,
      result: `KEY-ACCT-WINDOW TRIGGERED · DOT-HOS PASS`,
      status: 'ok',
    },
    {
      tool: 'sales_send_proactive_notice',
      args: vipStop?.accountId ?? 'key-account',
      result: `Store & Sales Director notified · ${receipt.id}`,
      status: 'ok',
    },
  ];

  return {
    trucks: updatedTrucks,
    receipt,
    selectedTruckId: target.id,
    entry: {
      id: `cmd-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
      timestamp: now,
      role: 'omnis',
      text: `${target.unitNumber} rerouted and re-sequenced. ${vipStop?.storeName ?? 'VIP stop'} now arrives inside its scheduled dock window, avoiding $${savings.toLocaleString()} in expected SLA exposure. Proactive notice sent to account leadership and store dock.`,
      prism,
      toolTrace,
      receiptId: receipt.id,
      actionTaken: `${target.unitNumber} bypassed congestion · Window protected`,
      customerNotice: {
        recipient: `${vipStop?.accountName ?? 'Key Account'} District Ops & ${vipStop?.storeCode ?? 'Store'}`,
        channel: 'Sales Director CC + Store SMS',
        message: `Core-Mark OMNIS Update: Driver ${target.driverName} bypassed corridor traffic to prioritize ${vipStop?.storeName ?? 'your store'}. Confirmed arrival inside your ${vipStop?.windowEnd ?? 'scheduled'} dock window.`,
      },
    },
  };
}

/**
 * Executes an OMNIS fleet command deterministically against the live fleet state.
 * Designed to be driven from the UI Command Bar, Voice input, or externally via window.OMNIS_FLEET / Claude tool calls.
 */
export function runOmnisCommand(
  rawCommand: string,
  trucks: Truck[],
  lastReceiptHash: string,
  actor: VerifiedReceipt['actor'] = 'OMNIS + PRISM',
): ExecutionOutcome {
  const cmd = rawCommand.trim();
  const lower = cmd.toLowerCase();
  const now = new Date().toISOString();

  // 1. Resolve all open exceptions cleanly with individual chained receipts
  if (lower.includes('resolve all') || lower.includes('fix all') || lower.includes('clear all')) {
    let working = trucks;
    let hash = lastReceiptHash;
    const actions: string[] = [];
    const createdReceipts: VerifiedReceipt[] = [];
    const combinedTrace: ToolTraceStep[] = [];

    for (const candidate of working) {
      const liveUnit = working.find((t) => t.id === candidate.id);
      if (liveUnit?.activeIncident) {
        const res = resolveSingleIncident(liveUnit, working, hash, actor);
        working = res.trucks;
        if (res.receipt) {
          hash = res.receipt.hash;
          createdReceipts.push(res.receipt);
          actions.push(res.entry.actionTaken ?? res.receipt.actionType);
        }
        if (res.entry.toolTrace) {
          combinedTrace.push(...res.entry.toolTrace.slice(-2));
        }
      }
    }

    const lastReceipt = createdReceipts[createdReceipts.length - 1];
    const totalSaved = createdReceipts.reduce((s, r) => s + r.expectedSavingsUsd, 0);

    return {
      trucks: working,
      receipt: lastReceipt,
      receipts: createdReceipts,
      entry: {
        id: `cmd-${Date.now()}`,
        timestamp: now,
        role: 'omnis',
        text:
          actions.length > 0
            ? `All ${actions.length} active exceptions resolved across SW-04 (${actions.join(' · ')}). Total expected loss avoided: $${totalSaved.toLocaleString()}. Fleet on-time rate restored to 100% and all cold-chain zones are in spec.`
            : 'All active fleet exceptions are already resolved. Every truck is on schedule and cold-chain compliant.',
        toolTrace: combinedTrace.length > 0 ? combinedTrace : undefined,
        receiptId: lastReceipt?.id,
      },
    };
  }

  // 2. Match any specific unit by number (418, 204, 311, 105) or domain keyword
  const matchedTruck =
    trucks.find((t) => lower.includes(t.unitNumber.toLowerCase()) || lower.includes(t.id.replace('cm-', ''))) ??
    (lower.includes('cold') || lower.includes('reefer') || lower.includes('temp')
      ? trucks.find((t) => t.activeIncident?.kind === 'cold_chain') ?? trucks.find((t) => t.id === 'cm-418')
      : undefined) ??
    (lower.includes('terrible') || lower.includes('reroute') || lower.includes('eta') || lower.includes('window')
      ? trucks.find((t) => t.activeIncident?.kind === 'eta_slip') ?? trucks.find((t) => t.id === 'cm-204')
      : undefined);

  if (matchedTruck) {
    if ((lower.includes('why') || lower.includes('explain')) && !lower.includes('resolve') && !lower.includes('reroute')) {
      const prism = evaluateTruckWithPrism(matchedTruck);
      return {
        trucks,
        selectedTruckId: matchedTruck.id,
        entry: {
          id: `cmd-${Date.now()}`,
          timestamp: now,
          role: 'omnis',
          text: prism
            ? `PRISM decision breakdown for ${matchedTruck.unitNumber}: breach probability ${Math.round(prism.probabilityOfBreach * 100)}%, unmitigated expected loss $${prism.expectedUnmitigatedLossUsd.toLocaleString()}. ${prism.recommendationSummary} Value of Information for an extra probe check: $${prism.voiProbeUsd.toLocaleString()}.`
            : `${matchedTruck.unitNumber} has no active incident — chilled zone is ${matchedTruck.reefer.chilledF.toFixed(1)} F and all stops are on schedule.`,
          prism: prism ?? undefined,
          toolTrace: [
            { tool: 'prism_evaluate_incident', args: matchedTruck.id, result: prism ? `P(breach)=${Math.round(prism.probabilityOfBreach * 100)}%` : 'nominal', status: 'ok' },
          ],
        },
      };
    }

    if (!matchedTruck.activeIncident) {
      return {
        trucks,
        selectedTruckId: matchedTruck.id,
        entry: {
          id: `cmd-${Date.now()}`,
          timestamp: now,
          role: 'omnis',
          text: `${matchedTruck.unitNumber} is already cleared and in spec (${matchedTruck.reefer.chilledF.toFixed(1)} F chilled, ${matchedTruck.speedMph} mph).`,
        },
      };
    }

    return resolveSingleIncident(matchedTruck, trucks, lastReceiptHash, actor);
  }

  // 3. Account exposure ranking query
  if (lower.includes('account') || lower.includes('worst') || lower.includes('exposed') || lower.includes('sales')) {
    const incidents = trucks.filter((t) => t.activeIncident);
    const lines = incidents
      .sort((a, b) => (b.activeIncident?.exposureUsd ?? 0) - (a.activeIncident?.exposureUsd ?? 0))
      .map((t) => {
        const stores = t.stops.filter((s) => s.status === 'at_risk').map((s) => s.storeName).join(', ');
        return `• ${t.unitNumber}: $${t.activeIncident!.exposureUsd.toLocaleString()} exposed — ${stores || t.activeIncident!.headline}`;
      });
    return {
      trucks,
      entry: {
        id: `cmd-${Date.now()}`,
        timestamp: now,
        role: 'omnis',
        text:
          lines.length > 0
            ? `Key-account exposure ranked by dollar impact:\n${lines.join('\n')}\nSay "Resolve all" or click any truck to execute PRISM mitigation.`
            : 'Zero key-account exposure right now — all 4 regional accounts are 100% on-time and cold-chain compliant.',
        toolTrace: [{ tool: 'fleet_get_status', args: 'SW-04', result: `${incidents.length} open exposures`, status: incidents.length > 0 ? 'alert' : 'ok' }],
      },
    };
  }

  // 4. Default: Executive Risk Brief
  const incidents = trucks.filter((t) => t.activeIncident);
  const totalExposure = incidents.reduce((sum, t) => sum + (t.activeIncident?.exposureUsd ?? 0), 0);
  const brief =
    incidents.length === 0
      ? "SW-04 Executive Brief: All units cleared. Zero cold-chain excursions, zero at-risk key-account windows, 100% verified SLA compliance across Terrible's, Maverik, Circle K, and 7-Eleven."
      : `SW-04 Executive Brief: ${incidents.length} active exceptions representing $${totalExposure.toLocaleString()} in load & SLA exposure:\n` +
        incidents
          .map(
            (t) =>
              `• ${t.unitNumber} (${t.driverName}): ${t.activeIncident!.headline} — $${t.activeIncident!.exposureUsd.toLocaleString()} exposed.`,
          )
          .join('\n') +
        '\nCommand "Resolve CM-418", "Reroute CM-204", or "Resolve all" to run PRISM triage and execute with verified receipts.';

  return {
    trucks,
    entry: {
      id: `cmd-${Date.now()}`,
      timestamp: now,
      role: 'omnis',
      text: brief,
      toolTrace: [
        { tool: 'fleet_get_status', args: 'SW-04', result: `${trucks.length} units · ${incidents.length} alerts`, status: incidents.length > 0 ? 'alert' : 'ok' },
      ],
    },
  };
}
