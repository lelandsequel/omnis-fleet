import { useState } from 'react';
import { CLAUDE_FLEET_TOOLS } from '../engine/claudeTools';

interface ClaudeBridgeModalProps {
  onClose: () => void;
}

export function ClaudeBridgeModal({ onClose }: ClaudeBridgeModalProps) {
  const [copied, setCopied] = useState(false);

  const schemaJson = JSON.stringify(CLAUDE_FLEET_TOOLS, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(schemaJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Claude and OMNIS Control Plane Integration">
      <div className="card modal-card">
        <div className="card-head">
          <div>
            <span className="eyebrow">Anthropic Enterprise Integration · Tool-Use Plane</span>
            <h2 className="card-title">Claude + OMNIS Fleet Bridge</h2>
          </div>
          <button type="button" className="ghost-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <p className="muted-copy">
          Plugs directly into an existing Anthropic Claude enterprise contract. Claude interprets Sales Director and Dispatch intent while PRISM enforces expected-loss math and OMNIS enforces hard FSMA / DOT rule gates before mutating live trucks.
        </p>

        <div className="bridge-grid">
          {CLAUDE_FLEET_TOOLS.map((tool) => (
            <div key={tool.name} className="bridge-tool-item">
              <code>{tool.name}</code>
              <span>{tool.description}</span>
            </div>
          ))}
        </div>

        <div className="bridge-footer">
          <span className="muted-mono">Live JS Bridge: window.OMNIS_FLEET.command(text)</span>
          <button type="button" className="primary-btn compact" onClick={handleCopy}>
            {copied ? 'Copied Tool Schema' : 'Copy Anthropic Tool JSON'}
          </button>
        </div>
      </div>
    </div>
  );
}
