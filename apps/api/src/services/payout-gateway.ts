import type { PayoutExecutionMode } from "../db/schema/finance";

export type PayoutDispatchRequest = {
  disbursementId: string;
  amountIdr: number;
  transferFeeIdr: number;
  bankCode: string;
  bankName: string;
  accountNumber?: string;
  accountNumberLast4: string;
  accountHolderName: string;
  referenceNumber?: string | null;
};

export type PayoutDispatchResult = {
  executionMode: PayoutExecutionMode;
  referenceNumber: string;
  gatewayTransactionId?: string | null;
  completedAt: Date;
};

export interface PayoutGateway {
  readonly mode: PayoutExecutionMode;
  dispatch(req: PayoutDispatchRequest): Promise<PayoutDispatchResult>;
}

// Initial release gateway (Founder Q4): Assisted transfer via business bank / Midtrans dashboard
// with mandatory transfer reference number. Swappable to MidtransIrisGateway or XenditDisbursementGateway.
export class ManualReferenceGateway implements PayoutGateway {
  readonly mode: PayoutExecutionMode = "manual_ref";

  async dispatch(req: PayoutDispatchRequest): Promise<PayoutDispatchResult> {
    const ref = req.referenceNumber?.trim();
    if (!ref || ref.length < 3) {
      throw new Error(
        "Nomor referensi transfer bank wajib diisi untuk menyelesaikan pencairan.",
      );
    }
    return {
      executionMode: this.mode,
      referenceNumber: ref,
      gatewayTransactionId: null,
      completedAt: new Date(),
    };
  }
}

export function getActivePayoutGateway(): PayoutGateway {
  return new ManualReferenceGateway();
}
