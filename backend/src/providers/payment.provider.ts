import { randomUUID } from "node:crypto";
import type { Currency, PaymentOutcome } from "@fena/shared";
import { config } from "../config";

export interface ChargeRequest {
  orderId: string;
  amountMinor: number;
  currency: Currency;
  outcome: PaymentOutcome;
}

export type ChargeResult =
  | { status: "SUCCEEDED"; providerReference: string }
  | { status: "FAILED"; failureReason: string };

export interface RefundRequest {
  orderId: string;
  providerReference: string;
  amountMinor: number;
  currency: Currency;
}

export interface RefundResult {
  refundReference: string;
}

export class TemporaryPaymentProviderError extends Error {}

export interface PaymentProvider {
  charge(request: ChargeRequest): Promise<ChargeResult>;
  refund(request: RefundRequest): Promise<RefundResult>;
}

export class FakePaymentProvider implements PaymentProvider {
  constructor(private readonly refundFailureRate: number) {}

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    if (request.outcome === "SUCCESS") {
      return { status: "SUCCEEDED", providerReference: `fake_${randomUUID()}` };
    }
    return { status: "FAILED", failureReason: "Card declined (simulated)" };
  }

  async refund(_request: RefundRequest): Promise<RefundResult> {
    if (Math.random() < this.refundFailureRate) {
      throw new TemporaryPaymentProviderError("Payment provider unavailable (simulated, REFUND_FAILURE_RATE)");
    }
    return { refundReference: `fake_refund_${randomUUID()}` };
  }
}

export const paymentProvider: PaymentProvider = new FakePaymentProvider(config.REFUND_FAILURE_RATE);
