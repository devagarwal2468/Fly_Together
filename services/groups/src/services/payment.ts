import { randomUUID } from 'node:crypto';

export interface CommitmentRequest {
  bookingRequestId: string;
  userId: string;
  /** Total the traveller committed to, paise. */
  amountPaise: number;
}

export interface Commitment {
  paymentStatus: 'SIMULATED';
  reference: string;
}

/**
 * Port for taking a traveller's commitment when they confirm a quote. A real implementation
 * (escrow / payment aggregator) plugs in here. Implementations must never receive card data:
 * that belongs to the provider's hosted checkout.
 */
export interface PaymentProvider {
  readonly name: string;
  recordCommitment(req: CommitmentRequest): Promise<Commitment>;
  releaseCommitment(reference: string): Promise<void>;
}

/** MVP provider: records that a commitment was made. No money moves and nothing is charged. */
export class SimulatedCommitmentProvider implements PaymentProvider {
  readonly name = 'simulated';
  readonly commitments = new Map<string, CommitmentRequest & { released: boolean }>();

  async recordCommitment(req: CommitmentRequest): Promise<Commitment> {
    if (!Number.isInteger(req.amountPaise) || req.amountPaise < 0) {
      throw new RangeError('amountPaise must be a non-negative integer');
    }
    const reference = `SIM-${randomUUID()}`;
    this.commitments.set(reference, { ...req, released: false });
    return { paymentStatus: 'SIMULATED', reference };
  }

  async releaseCommitment(reference: string): Promise<void> {
    const c = this.commitments.get(reference);
    if (c) c.released = true;
  }
}
