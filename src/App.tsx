import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountsView } from './components/AccountsView';
import { AzSafetyView } from './components/AzSafetyView';
import { ClaudeBridgeModal } from './components/ClaudeBridgeModal';
import { FleetMap } from './components/FleetMap';
import { OmnisConsole } from './components/OmnisConsole';
import { TruckInspector } from './components/TruckInspector';
import { createInitialFleet, INITIAL_ACCOUNTS } from './data/southwestFleet';
import { CLAUDE_FLEET_TOOLS } from './engine/claudeTools';
import { runOmnisCommand, verifyReceiptChain } from './engine/omnisControl';
import { evaluateTruckWithPrism } from './engine/prismFleet';
import { advanceFleetTick, injectLiveIncident } from './engine/simulation';
import type { CommandEntry, FleetView, Truck, VerifiedReceipt } from './types/fleet';

const GENESIS_HASH = '00000000000000000000000000000000';

const INITIAL_ENTRIES: CommandEntry[] = [
  {
    id: 'init-1',
    timestamp: new Date().toISOString(),
    role: 'omnis',
    text: "SW-04 Henderson Division live telemetry online. 2 active exceptions detected ($23,000 combined load & SLA exposure): CM-418 chilled zone climbing past 44.3 F and CM-204 slipping +41m past Terrible's #412 VIP window. Tap 'Watch OMNIS Run' or issue any command.",
  },
];

declare global {
  interface Window {
    OMNIS_FLEET?: {
      listTrucks: () => Truck[];
      inspectTruck: (truckId: string) => Truck | undefined;
      evaluatePrism: (truckId: string) => ReturnType<typeof evaluateTruckWithPrism>;
      command: (text: string) => { receipt?: VerifiedReceipt; summary: string };
      injectIncident: () => string;
      getTools: () => typeof CLAUDE_FLEET_TOOLS;
      getReceipts: () => VerifiedReceipt[];
      verifyChain: () => boolean;
      reset: () => void;
    };
  }
}

export default function App() {
  const [view, setView] = useState<FleetView>(() => {
    const p = new URLSearchParams(window.location.search).get('tab');
    return p === 'az' || p === 'az_safety' ? 'az_safety' : 'command';
  });
  const [trucks, setTrucks] = useState<Truck[]>(() => createInitialFleet());
  const [selectedTruckId, setSelectedTruckId] = useState<string>('cm-418');
  const [receipts, setReceipts] = useState<VerifiedReceipt[]>([]);
  const [entries, setEntries] = useState<CommandEntry[]>(INITIAL_ENTRIES);
  const [liveSim, setLiveSim] = useState<boolean>(true);
  const [bridgeOpen, setBridgeOpen] = useState<boolean>(false);
  const [demoBanner, setDemoBanner] = useState<string | null>(null);
  const demoTimersRef = useRef<number[]>([]);

  // Keep refs fresh for async demo steps & external window bridge
  const trucksRef = useRef(trucks);
  const receiptsRef = useRef(receipts);
  trucksRef.current = trucks;
  receiptsRef.current = receipts;

  const selectedTruck = useMemo(
    () => trucks.find((t) => t.id === selectedTruckId) ?? trucks[0],
    [trucks, selectedTruckId],
  );

  // Real-time subtle truck motion & reefer drift ticker
  useEffect(() => {
    if (!liveSim) return;
    const id = window.setInterval(() => {
      setTrucks((prev) => advanceFleetTick(prev));
    }, 2200);
    return () => window.clearInterval(id);
  }, [liveSim]);

  const clearDemoTimers = useCallback(() => {
    for (const tid of demoTimersRef.current) {
      window.clearTimeout(tid);
    }
    demoTimersRef.current = [];
  }, []);

  useEffect(() => clearDemoTimers, [clearDemoTimers]);

  const handleCommand = useCallback(
    (commandText: string, actor: VerifiedReceipt['actor'] = 'OMNIS + PRISM') => {
      const currentTrucks = trucksRef.current;
      const currentReceipts = receiptsRef.current;
      const prevHash = currentReceipts.length > 0 ? currentReceipts[currentReceipts.length - 1].hash : GENESIS_HASH;
      const operatorEntry: CommandEntry = {
        id: `op-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        role: 'operator',
        text: commandText,
      };
      const outcome = runOmnisCommand(commandText, currentTrucks, prevHash, actor);
      trucksRef.current = outcome.trucks;
      setTrucks(outcome.trucks);
      if (outcome.selectedTruckId) setSelectedTruckId(outcome.selectedTruckId);
      const addedReceipts = outcome.receipts ?? (outcome.receipt ? [outcome.receipt] : []);
      if (addedReceipts.length > 0) {
        const nextReceipts = [...currentReceipts, ...addedReceipts];
        receiptsRef.current = nextReceipts;
        setReceipts(nextReceipts);
      }
      setEntries((prev) => [...prev, operatorEntry, outcome.entry]);
      return { receipt: outcome.receipt, summary: outcome.entry.text };
    },
    [],
  );

  const handleInjectIncident = useCallback(() => {
    const res = injectLiveIncident(trucksRef.current);
    trucksRef.current = res.trucks;
    setTrucks(res.trucks);
    if (res.truckId) setSelectedTruckId(res.truckId);
    setEntries((prev) => [
      ...prev,
      {
        id: `inj-${Date.now()}`,
        timestamp: new Date().toISOString(),
        role: 'omnis',
        text: res.summary,
      },
    ]);
    return res.summary;
  }, []);

  const handleReset = useCallback(() => {
    clearDemoTimers();
    setDemoBanner(null);
    const fresh = createInitialFleet();
    trucksRef.current = fresh;
    receiptsRef.current = [];
    setTrucks(fresh);
    setSelectedTruckId('cm-418');
    setReceipts([]);
    setEntries(INITIAL_ENTRIES);
    setView('command');
  }, [clearDemoTimers]);

  const handleWatchDemo = useCallback(() => {
    handleReset();
    setDemoBanner('1/4 · Monitoring SW-04: CM-418 chilled zone breaching FSMA 41°F limit ($18,400 exposed)');

    const t1 = window.setTimeout(() => {
      setDemoBanner('2/4 · Claude + PRISM dispatching pre-cooled relief unit CM-409 & notifying stores');
      handleCommand('Resolve cold-chain excursion on CM-418 with PRISM relief transfer', 'CLAUDE + OMNIS');
    }, 2800);

    const t2 = window.setTimeout(() => {
      setSelectedTruckId('cm-204');
      setDemoBanner("3/4 · Pivoting to CM-204: I-15 delay threatening Terrible's #412 VIP window (+41m)");
    }, 5800);

    const t3 = window.setTimeout(() => {
      setDemoBanner("3/4 · Executing Eastern Ave bypass re-sequence & proactive Sales Director alert");
      handleCommand("Reroute CM-204 to protect Terrible's #412 VIP window", 'CLAUDE + OMNIS');
    }, 8200);

    const t4 = window.setTimeout(() => {
      setView('accounts');
      setDemoBanner('4/4 · Complete: 100% On-Time · All Cold-Chain In Spec · Tamper-Proof Receipts Sealed');
    }, 11200);

    const t5 = window.setTimeout(() => {
      setDemoBanner(null);
    }, 16500);

    demoTimersRef.current = [t1, t2, t3, t4, t5];
  }, [handleReset, handleCommand]);

  const handleExportAudit = useCallback(() => {
    const packet = {
      division: 'SW-04 Henderson Distribution Center',
      exportedAt: new Date().toISOString(),
      chainVerified: verifyReceiptChain(receiptsRef.current),
      receiptCount: receiptsRef.current.length,
      totalProtectedUsd: receiptsRef.current.reduce((s, r) => s + r.expectedSavingsUsd, 0),
      receipts: receiptsRef.current,
    };
    const blob = new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnis-fleet-fsma-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Expose live OMNIS / Claude programmatic control bridge on window.OMNIS_FLEET
  useEffect(() => {
    window.OMNIS_FLEET = {
      listTrucks: () => trucksRef.current,
      inspectTruck: (id) => trucksRef.current.find((t) => t.id === id),
      evaluatePrism: (id) => {
        const t = trucksRef.current.find((item) => item.id === id);
        return t ? evaluateTruckWithPrism(t) : null;
      },
      command: (text) => handleCommand(text, 'CLAUDE + OMNIS'),
      injectIncident: handleInjectIncident,
      getTools: () => CLAUDE_FLEET_TOOLS,
      getReceipts: () => receiptsRef.current,
      verifyChain: () => verifyReceiptChain(receiptsRef.current),
      reset: handleReset,
    };
    return () => {
      delete window.OMNIS_FLEET;
    };
  }, [handleCommand, handleInjectIncident, handleReset]);

  const metrics = useMemo(() => {
    const allStops = trucks.flatMap((t) => t.stops);
    const atRiskStops = allStops.filter((s) => s.status === 'at_risk').length;
    const coldAlerts = trucks.filter((t) => t.activeIncident?.kind === 'cold_chain').length;
    const onTimePct = allStops.length === 0 ? 100 : Math.round(((allStops.length - atRiskStops) / allStops.length) * 1000) / 10;
    const totalSaved = receipts.reduce((sum, r) => sum + r.expectedSavingsUsd, 0);
    return {
      activeCount: trucks.filter((t) => t.status !== 'standby').length,
      totalTrucks: trucks.length,
      atRiskStops,
      coldAlerts,
      onTimePct,
      totalSaved,
    };
  }, [trucks, receipts]);

  const chainValid = useMemo(() => verifyReceiptChain(receipts), [receipts]);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">O</div>
          <div>
            <h1 className="brand-title">OMNIS FLEET</h1>
            <p className="brand-sub">Distribution & Cold-Chain Command · SW-04</p>
          </div>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="status-chip interactive"
            onClick={() => setBridgeOpen(true)}
            title="View Claude Tool-Use Control Plane Schema"
          >
            Claude Tools (6)
          </button>
          <button
            type="button"
            className={`ghost-btn sim-toggle ${liveSim ? 'live' : ''}`}
            onClick={() => setLiveSim((v) => !v)}
          >
            {liveSim ? '● Live Feed' : 'Feed Paused'}
          </button>
          <button
            type="button"
            className="ghost-btn"
            data-testid="watch-demo-btn"
            onClick={handleWatchDemo}
          >
            Watch OMNIS Run
          </button>
          <button
            type="button"
            className="primary-btn compact"
            data-testid="resolve-all-top-btn"
            onClick={() => handleCommand('Resolve all active fleet exceptions')}
            disabled={metrics.atRiskStops === 0 && metrics.coldAlerts === 0}
          >
            {metrics.atRiskStops === 0 && metrics.coldAlerts === 0 ? 'All Clear' : 'Auto-Resolve'}
          </button>
        </div>
      </header>

      {demoBanner && (
        <div className="demo-banner" role="status" data-testid="demo-banner">
          <span>{demoBanner}</span>
          <button type="button" className="ghost-btn" onClick={() => { clearDemoTimers(); setDemoBanner(null); }}>
            Dismiss
          </button>
        </div>
      )}

      {/* Executive KPI Strip (hidden on AZ Consulting view which renders its own focused 3-metric strip) */}
      {view !== 'az_safety' && (
        <section className="kpi-strip" aria-label="Division live metrics">
          <div className="kpi-card">
            <span className="tele-label">On-Time Rate</span>
            <strong className={metrics.onTimePct >= 95 ? 'val-emerald' : 'val-amber'}>{metrics.onTimePct.toFixed(1)}%</strong>
            <span className="tele-sub">{metrics.activeCount}/{metrics.totalTrucks} units rolling</span>
          </div>
          <div className="kpi-card">
            <span className="tele-label">Cold-Chain</span>
            <strong className={metrics.coldAlerts > 0 ? 'val-crimson' : 'val-emerald'}>
              {metrics.coldAlerts > 0 ? `${metrics.coldAlerts} Alert` : 'All In Spec'}
            </strong>
            <span className="tele-sub">FSMA 41°F chilled gate</span>
          </div>
          <div className="kpi-card">
            <span className="tele-label">Stores at Risk</span>
            <strong className={metrics.atRiskStops > 0 ? 'val-amber' : 'val-emerald'}>{metrics.atRiskStops}</strong>
            <span className="tele-sub">Proactive Sales watch</span>
          </div>
          <div className="kpi-card">
            <span className="tele-label">Protected Today</span>
            <strong className="val-emerald">${metrics.totalSaved.toLocaleString()}</strong>
            <span className="tele-sub">{receipts.length} verified actions</span>
          </div>
        </section>
      )}

      {bridgeOpen ? (
        <main className="main">
          <ClaudeBridgeModal onClose={() => setBridgeOpen(false)} />
        </main>
      ) : (
        <main className="main">
          {view === 'command' && (
            <div className="command-layout">
              <div className="command-left">
                <FleetMap
                  trucks={trucks}
                  selectedTruckId={selectedTruck.id}
                  onSelectTruck={setSelectedTruckId}
                />
                <OmnisConsole
                  entries={entries}
                  receipts={receipts}
                  chainValid={chainValid}
                  onSubmitCommand={(cmd) => handleCommand(cmd)}
                  onInjectIncident={handleInjectIncident}
                  onExportAudit={handleExportAudit}
                  onReset={handleReset}
                />
              </div>
              <TruckInspector
                truck={selectedTruck}
                onExecuteCommand={(cmd) => handleCommand(cmd)}
              />
            </div>
          )}

          {view === 'accounts' && (
            <AccountsView
              accounts={INITIAL_ACCOUNTS}
              trucks={trucks}
              onInspectTruck={(id) => {
                setSelectedTruckId(id);
                setView('command');
              }}
              onExecuteCommand={(cmd) => handleCommand(cmd)}
            />
          )}

          {view === 'az_safety' && <AzSafetyView />}

          {view === 'control' && (
            <OmnisConsole
              entries={entries}
              receipts={receipts}
              chainValid={chainValid}
              onSubmitCommand={(cmd) => handleCommand(cmd)}
              onInjectIncident={handleInjectIncident}
              onExportAudit={handleExportAudit}
              onReset={handleReset}
            />
          )}
        </main>
      )}

      <nav className="bottom-nav" aria-label="Primary fleet navigation">
        <button type="button" className={view === 'command' ? 'active' : ''} onClick={() => setView('command')}>
          Fleet Command
        </button>
        <button type="button" className={view === 'accounts' ? 'active' : ''} onClick={() => setView('accounts')}>
          My Accounts
        </button>
        <button type="button" className={view === 'az_safety' ? 'active' : ''} onClick={() => setView('az_safety')}>
          AZ Safety &amp; OT
        </button>
        <button type="button" className={view === 'control' ? 'active' : ''} onClick={() => setView('control')}>
          OMNIS Control
        </button>
      </nav>
    </div>
  );
}
