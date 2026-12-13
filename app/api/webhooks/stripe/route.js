import { NextResponse } from 'next/server';
import {
  applyCheckoutCompleted,
  getCredits,
  getProcessedEventIds,
} from '../../../../lib/mockDb';

// [VULN-4a] 未校验 Stripe webhook 签名（应使用
// stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET)），
// 任何人都能伪造支付成功事件。
// [VULN-4b] 未按 event.id 做幂等去重：Stripe 的正常重试或恶意重放
// 都会导致同一笔支付重复入账。
export async function POST(request) {
  const event = await request.json();

  if (event?.type === 'checkout.session.completed') {
    const { userId, amount } = event.data.object;
    const newBalance = applyCheckoutCompleted(userId, amount);
    return NextResponse.json({
      received: true,
      credited: { userId, amount, newBalance },
      signatureVerified: false,
      idempotencyChecked: false,
    });
  }

  return NextResponse.json({ received: true });
}

export async function GET() {
  return NextResponse.json({
    balances: getCredits(),
    processedEventIds: getProcessedEventIds(),
  });
}
