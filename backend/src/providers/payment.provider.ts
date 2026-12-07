import { randomUUID } from "node:crypto";
import type { Currency, PaymentOutcome } from "@fena/shared";

export interface ChargeRequest {
  orderId: string;
  amountMinor: number;
  currency: Currency;
  outcome: PaymentOutcome;
}

export type ChargeResult =
  | { status: "SUCCEEDED"; providerReference: string }
  | { status: "FAILED"; failureReason: string };

export interface PaymentProvider {
  charge(request: ChargeRequest): Promise<ChargeResult>;
}

export class FakePaymentProvider implements PaymentProvider {
  async charge(request: ChargeRequest): Promise<ChargeResult> {
    if (request.outcome === "SUCCESS") {
      return { status: "SUCCEEDED", providerReference: `fake_${randomUUID()}` };
    }
    return { status: "FAILED", failureReason: "Card declined (simulated)" };
  }
}

export const paymentProvider: PaymentProvider = new FakePaymentProvider();
