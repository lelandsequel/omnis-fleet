/**
 * Anthropic Claude / OMNIS Tool-Use Schema Definitions.
 * Core-Mark's existing enterprise Claude license plugs directly into these 6 deterministic
 * control-plane tools — Claude handles natural-language intent while PRISM & OMNIS enforce
 * expected-loss math, FSMA/DOT rule gates, and SHA-256 receipts.
 */
export interface ClaudeToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
}

export const CLAUDE_FLEET_TOOLS: ClaudeToolDefinition[] = [
  {
    name: 'fleet_get_status',
    description: 'Return real-time telemetry, reefer temperatures, DOT HOS, and active exceptions across SW-04.',
    input_schema: {
      type: 'object',
      properties: {
        division: { type: 'string', description: 'Optional distribution center code (e.g. SW-04)' },
      },
    },
  },
  {
    name: 'fleet_inspect_truck',
    description: 'Inspect a specific unit including 3-zone reefer trend, route polyline, and stop-level delivery windows.',
    input_schema: {
      type: 'object',
      properties: {
        truck_id: { type: 'string', description: 'Unit ID such as cm-418 or cm-204' },
      },
      required: ['truck_id'],
    },
  },
  {
    name: 'prism_evaluate_incident',
    description: 'Run deterministic PRISM expected-loss & Value-of-Information triage across intervention options.',
    input_schema: {
      type: 'object',
      properties: {
        truck_id: { type: 'string', description: 'Unit ID with active cold-chain or ETA incident' },
      },
      required: ['truck_id'],
    },
  },
  {
    name: 'omnis_check_rules',
    description: 'Evaluate deterministic FSMA-204, DOT-HOS-11HR, and Key Account SLA gates prior to mutating dispatch.',
    input_schema: {
      type: 'object',
      properties: {
        truck_id: { type: 'string', description: 'Unit ID to validate against compliance rule graph' },
      },
      required: ['truck_id'],
    },
  },
  {
    name: 'fleet_execute_resolution',
    description: 'Execute a rule-cleared relief transfer or route re-sequence and mint a hash-chained verified receipt.',
    input_schema: {
      type: 'object',
      properties: {
        truck_id: { type: 'string', description: 'Unit ID to resolve' },
        action: { type: 'string', description: 'relief_transfer | resequence_and_notify' },
      },
      required: ['truck_id', 'action'],
    },
  },
  {
    name: 'sales_send_proactive_notice',
    description: 'Dispatch proactive store-manager and Sales Director ETA/cold-chain protection alerts.',
    input_schema: {
      type: 'object',
      properties: {
        account_id: { type: 'string', description: 'Key account ID (e.g. acct-terribles, acct-maverik)' },
        message: { type: 'string', description: 'Verified status update for store manager and account rep' },
      },
      required: ['account_id', 'message'],
    },
  },
];
