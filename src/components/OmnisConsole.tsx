import { useState } from 'react';
import type { FormEvent } from 'react';
import type { CommandEntry, VerifiedReceipt } from '../types/fleet';
import { ReceiptBadge } from './ReceiptBadge';

interface OmnisConsoleProps {
  entries: CommandEntry[];
  receipts: VerifiedReceipt[];
  chainValid: boolean;
  onSubmitCommand: (command: string) => void;
  onInjectIncident: () => void;
  onExportAudit: () => void;
  onReset: () => void;
}

const QUICK_COMMANDS = [
  { label: 'Executive Risk Brief', cmd: 'Give me the SW-04 executive risk brief for key accounts' },
  { label: 'Why Relief for CM-418?', cmd: 'Why did PRISM recommend relief transfer on CM-418?' },
  { label: 'Resolve CM-418 Cold Chain', cmd: 'Resolve cold-chain excursion on CM-418 with PRISM relief transfer' },
  { label: 'Reroute CM-204 VIP Window', cmd: "Reroute CM-204 to protect Terrible's #412 VIP window" },
  { label: 'Resolve All Exceptions', cmd: 'Resolve all active fleet exceptions' },
];

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
};

export function OmnisConsole({
  entries,
  receipts,
  chainValid,
  onSubmitCommand,
  onInjectIncident,
  onExportAudit,
  onReset,
}: OmnisConsoleProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const receiptMap = new Map(receipts.map((r) => [r.id, r]));

  const SpeechApi =
    typeof window !== 'undefined'
      ? ((window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
          .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition)
      : undefined;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSubmitCommand(input.trim());
    setInput('');
  };

  const handleVoice = () => {
    if (!SpeechApi || listening) return;
    const rec = new SpeechApi();
    rec.lang = 'en-US';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (evt) => {
      const transcript = evt.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onSubmitCommand(transcript);
      }
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <section className="card console-card" aria-label="OMNIS Fleet Command Console">
      <div className="card-head">
        <div>
          <span className="eyebrow">Claude-Ready Control Plane · Deterministic Rule Gate</span>
          <h2 className="card-title">OMNIS Command</h2>
        </div>
        <div className="console-head-actions">
          <span className={`ledger-status ${chainValid ? 'valid' : 'invalid'}`}>
            {receipts.length} Verified {receipts.length === 1 ? 'Receipt' : 'Receipts'}
          </span>
          <button type="button" className="ghost-btn" data-testid="inject-incident-btn" onClick={onInjectIncident}>
            + Incident
          </button>
          <button
            type="button"
            className="ghost-btn"
            data-testid="export-audit-btn"
            onClick={onExportAudit}
            disabled={receipts.length === 0}
          >
            Export FSMA
          </button>
          <button type="button" className="ghost-btn" onClick={onReset}>
            Reset
          </button>
        </div>
      </div>

      <div className="quick-cmd-row" aria-label="One-tap OMNIS commands">
        {QUICK_COMMANDS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="quick-cmd-pill"
            onClick={() => onSubmitCommand(item.cmd)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="console-feed" data-testid="omnis-console-feed">
        {entries.map((entry) => {
          const receipt = entry.receiptId ? receiptMap.get(entry.receiptId) : undefined;
          return (
            <div key={entry.id} className={`console-msg role-${entry.role}`}>
              <div className="console-msg-meta">
                <span>{entry.role === 'operator' ? 'OPERATOR' : 'OMNIS + PRISM'}</span>
                {receipt && <ReceiptBadge receipt={receipt} />}
              </div>
              {entry.toolTrace && entry.toolTrace.length > 0 && (
                <div className="tool-trace-strip" data-testid="tool-trace-strip">
                  {entry.toolTrace.map((step, idx) => (
                    <div key={`${step.tool}-${idx}`} className={`trace-pill trace-${step.status}`}>
                      <span className="trace-fn">{step.tool}({step.args})</span>
                      <span className="trace-res">{step.result}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="console-msg-text">{entry.text}</p>
              {entry.customerNotice && (
                <div className="notice-preview">
                  <span className="eyebrow">Outbound Notice · {entry.customerNotice.channel}</span>
                  <strong>To: {entry.customerNotice.recipient}</strong>
                  <p>{entry.customerNotice.message}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form className="console-form" onSubmit={handleSubmit}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Command OMNIS (e.g. 'Resolve CM-418' or 'Why relief transfer?')..."
          aria-label="OMNIS command input"
        />
        {SpeechApi && (
          <button
            type="button"
            className={`ghost-btn voice-btn ${listening ? 'listening' : ''}`}
            aria-label="Voice command"
            onClick={handleVoice}
          >
            {listening ? 'Listening…' : 'Voice'}
          </button>
        )}
        <button type="submit" className="primary-btn">
          Execute
        </button>
      </form>
    </section>
  );
}
