/** Shape returned by every Server Action used with useActionState. Safe to send to the client. */
export interface ActionState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Echo of submitted text fields so a failed form keeps what the person typed. */
  values?: Record<string, string>;
  reason?: string;
  /** Group ids for MATCHING_GROUP_EXISTS. */
  groupIds?: string[];
  requestId?: string;
  /** Changes on every submit so effects (toasts) can react to repeated results. */
  at?: number;
}

export const idle: ActionState = { status: 'idle' };
