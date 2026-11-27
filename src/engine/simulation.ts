import type { GeoCoord, Truck } from '../types/fleet';

function interpolatePolyline(points: GeoCoord[], tRaw: number): { coord: GeoCoord; headingDeg: number } {
  if (points.length === 0) return { coord: { lat: 36.12, lon: -115.17 }, headingDeg: 0 };
  if (points.length === 1) return { coord: points[0], headingDeg: 0 };

  const t = Math.max(0, Math.min(0.9999, tRaw));
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const dLat = points[i + 1].lat - points[i].lat;
    const dLon = points[i + 1].lon - points[i].lon;
    const len = Math.hypot(dLat, dLon);
    segLengths.push(len);
    totalLen += len;
  }
  if (totalLen <= 1e-9) return { coord: points[0], headingDeg: 0 };

  let target = t * totalLen;
  for (let i = 0; i < segLengths.length; i += 1) {
    if (target <= segLengths[i] || i === segLengths.length - 1) {
      const frac = segLengths[i] > 1e-9 ? target / segLengths[i] : 0;
      const a = points[i];
      const b = points[i + 1];
      const heading = ((Math.atan2(b.lon - a.lon, b.lat - a.lat) * 180) / Math.PI + 360) % 360;
      return {
        coord: {
          lat: a.lat + (b.lat - a.lat) * frac,
          lon: a.lon + (b.lon - a.lon) * frac,
        },
        headingDeg: Math.round(heading),
      };
    }
    target -= segLengths[i];
  }
  return { coord: points[points.length - 1], headingDeg: 0 };
}

/**
 * Advances live fleet telemetry by one simulation tick (~2s real time):
 * - Smoothly moves rolling trucks along their corridor polyline
 * - Drifts active cold-chain excursions upward (creating real spoilage urgency)
 * - Cools resolved trucks smoothly back into emerald spec
 */
export function advanceFleetTick(trucks: Truck[]): Truck[] {
  return trucks.map((truck) => {
    const isMoving = truck.status !== 'standby' && truck.routePolyline.length > 1 && truck.speedMph > 0;
    const speedStep = truck.speedMph / 4200; // subtle, realistic live motion
    let nextProgress = truck.routeProgress;
    let nextCoord = truck.coord;
    let nextHeading = truck.headingDeg;

    if (isMoving) {
      nextProgress = truck.routeProgress + speedStep;
      if (nextProgress > 0.94) nextProgress = 0.25;
      const interp = interpolatePolyline(truck.routePolyline, nextProgress);
      nextCoord = interp.coord;
      nextHeading = interp.headingDeg;
    }

    let nextChilled = truck.reefer.chilledF;
    if (truck.activeIncident?.kind === 'cold_chain') {
      nextChilled = Math.min(47.2, Math.round((truck.reefer.chilledF + 0.14) * 10) / 10);
    } else if (truck.status === 'resolved' && truck.reefer.chilledF > 35.1) {
      nextChilled = Math.max(35.0, Math.round((truck.reefer.chilledF - 0.18) * 10) / 10);
    } else {
      const jitter = ((truck.lastPingSecAgo % 3) - 1) * 0.05;
      nextChilled = Math.round((truck.reefer.chilledF + jitter) * 10) / 10;
    }

    const nextHistory = [...truck.reefer.chilledHistoryF.slice(-11), nextChilled];

    return {
      ...truck,
      coord: nextCoord,
      routeProgress: nextProgress,
      headingDeg: nextHeading,
      lastPingSecAgo: (truck.lastPingSecAgo + 2) % 8 + 1,
      reefer: {
        ...truck.reefer,
        chilledF: nextChilled,
        chilledHistoryF: nextHistory,
      },
    };
  });
}

/**
 * Injects a fresh realistic incident onto an on-time truck (CM-311 or CM-105)
 * so operators can stress-test OMNIS + PRISM live during an executive demo.
 */
export function injectLiveIncident(trucks: Truck[]): {
  trucks: Truck[];
  truckId: string | null;
  summary: string;
} {
  const cm311 = trucks.find((t) => t.id === 'cm-311' && !t.activeIncident);
  if (cm311) {
    const updated = trucks.map((t) => {
      if (t.id !== 'cm-311') return t;
      return {
        ...t,
        status: 'eta_risk' as const,
        speedMph: 11,
        activeIncident: {
          id: `inc-311-eta-${Date.now()}`,
          kind: 'eta_slip' as const,
          severity: 'warning' as const,
          headline: 'I-15 N lane closure at Craig Rd: +34 min slip on Maverik #531',
          detail: 'North Las Vegas arterial gridlock threatens 11:30 Speedway corridor dock slot ($9,200 load).',
          exposureUsd: 6400,
          recommendedActionId: 'resequence_and_notify',
        },
        stops: t.stops.map((s) =>
          s.storeCode === 'MVK-531'
            ? { ...s, status: 'at_risk' as const, delayMinutes: 34, eta: '12:18' }
            : s,
        ),
      };
    });
    return {
      trucks: updated,
      truckId: 'cm-311',
      summary: 'Injected live I-15 North traffic delay on CM-311 (+34 min slip on Maverik #531).',
    };
  }

  const cm105 = trucks.find((t) => t.id === 'cm-105' && !t.activeIncident);
  if (cm105) {
    const updated = trucks.map((t) => {
      if (t.id !== 'cm-105') return t;
      return {
        ...t,
        status: 'temp_excursion' as const,
        reefer: {
          ...t.reefer,
          chilledF: 43.2,
          chilledTrendFPer15m: 1.8,
          probeVerified: false,
          chilledHistoryF: [...t.reefer.chilledHistoryF.slice(-9), 39.8, 41.6, 43.2],
        },
        activeIncident: {
          id: `inc-105-cold-${Date.now()}`,
          kind: 'cold_chain' as const,
          severity: 'critical' as const,
          headline: 'Chilled zone at 43.2 F (FSMA limit 41.0 F)',
          detail: 'Compressor cycling fault on Henderson South route carrying $12,300 chilled load.',
          exposureUsd: 12300,
          recommendedActionId: 'relief_transfer',
        },
        stops: t.stops.map((s) => ({ ...s, status: 'at_risk' as const })),
      };
    });
    return {
      trucks: updated,
      truckId: 'cm-105',
      summary: 'Injected live cold-chain compressor fault on CM-105 (43.2 F chilled zone).',
    };
  }

  return {
    trucks,
    truckId: null,
    summary: 'All active corridor trucks already have open incidents — resolve or reset first.',
  };
}
