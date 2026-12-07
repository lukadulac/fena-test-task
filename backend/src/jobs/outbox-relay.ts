import { prisma } from "../db";
import type { OutboxEventToPublish } from "./queues";

export const OUTBOX_BATCH_SIZE = 100;

export async function relayOutboxEvents(publish: (event: OutboxEventToPublish) => Promise<void>): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const events = await tx.$queryRaw<OutboxEventToPublish[]>`
      SELECT id, type, "orderId" FROM "OutboxEvent"
      WHERE "publishedAt" IS NULL
      ORDER BY "createdAt"
      LIMIT ${OUTBOX_BATCH_SIZE}
      FOR UPDATE SKIP LOCKED`;

    for (const event of events) {
      await publish(event);
    }

    if (events.length > 0) {
      await tx.outboxEvent.updateMany({
        where: { id: { in: events.map((event) => event.id) } },
        data: { publishedAt: new Date() },
      });
    }
    return events.length;
  });
}
