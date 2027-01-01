// Pictures of the drawing board, the form builder and the website: kept apart from iconMap.ts, which every page loads.
import type { IconName } from './iconMap'

/** The kinds of boxes on the workflow drawing board. */
export const WORKFLOW_ICONS = {
  START: 'trigger',
  TASK: 'task',
  DECISION: 'decision',
  APPROVAL: 'approval',
  CONDITION: 'condition',
  WAIT: 'wait',
  EMAIL: 'send-email',
  WEBHOOK: 'webhook',
  NOTIFY: 'notify',
  END: 'end',
  SUBFLOW: 'subflow',
  AI_AGENT: 'ai-agent',
  AI_ROUTER: 'ai-router',
  AI_EXTRACT: 'ai-extract',
  AI_WRITE: 'ai-write',
  AI_GUARD: 'ai-guard',
} as const satisfies Record<string, IconName>

/** The field types of the form builder. */
export const FIELD_ICONS: Record<string, IconName> = {
  TEXT: 'short-text',
  LONG_TEXT: 'long-text',
  NUMBER: 'number',
  LARGE_NUMBER: 'large-number',
  CURRENCY: 'currency',
  AUTO_NUMBER: 'auto-number',
  DATE: 'date',
  DATETIME: 'date-and-time',
  TIME: 'time',
  YES_NO: 'yes-no',
  HYPERLINK: 'hyperlink',
  ATTACHMENT: 'attachment',
  OLE_OBJECT: 'ole-object',
  CALCULATED: 'calculated',
  MASTER_DATA: 'data-lookup',
  DROPDOWN: 'dropdown',
}

/** The cards of the website; the keys are the icon names saved in the website content. */
export const WEBSITE_ICONS = {
  layers: 'platform',
  grid: 'dashboard',
  pulse: 'pulse',
  clock: 'time',
  users: 'users',
  database: 'master-data',
  truck: 'truck-route',
  ship: 'shipments',
  globe: 'globe',
  shield: 'ai-guard',
  file: 'file',
  box: 'operations',
} as const satisfies Record<string, IconName>
