import { useState } from 'react';
import type { VerifiedReceipt } from '../types/fleet';

interface ReceiptBadgeProps {
  receipt: VerifiedReceipt;
}

/**
 * Quiet 13px shield-check receipt trigger. Expands on tap to inspect deterministic rules & hash chain.
 */
export function ReceiptBadge({ receipt }: ReceiptBadgeProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="receipt-wrap">
      <button
        type="button"
        className="receipt-trigger"
        aria-expanded={open}
        aria-label={`Inspect verified receipt ${receipt.id}`}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
        <span>{receipt.id}</span>
      </button>

      {open && (
        <div className="receipt-drawer" data-testid={`receipt-detail-${receipt.id}`}>
          <div className="receipt-meta-row">
            <span>Actor: {receipt.actor}</span>
            <span>Action: {receipt.actionType}</span>
            <span>Est. Saved: ${receipt.expectedSavingsUsd.toLocaleString()}</span>
          </div>
          <div className="receipt-rules">
            {receipt.rulesChecked.map((rule) => (
              <div key={rule.ruleId} className="receipt-rule-line">
                <span className={`rule-badge rule-${rule.status.toLowerCase()}`}>{rule.status}</span>
                <span className="rule-id">{rule.ruleId}</span>
                <span className="rule-desc">{rule.detail}</span>
              </div>
            ))}
          </div>
          <div className="receipt-hash">
            <span>SHA-256 Chain: {receipt.hash}</span>
          </div>
        </div>
      )}
    </div>
  );
}
