import { findUserById } from "@/lib/auth";
import { mapMidtransStatus, verifyMidtransSignature } from "@/lib/billing";
import { sendPaymentSuccessEmail } from "@/lib/billing-email";
import { errorToResponse, jsonError, jsonOk, publicUrl, readJson } from "@/lib/http";
import { getOrderById, markOrderPaid, setOrderStatus } from "@/lib/repo";

/**
 * Webhook notifikasi pembayaran Midtrans (tanpa auth sesi — dipanggil server Midtrans).
 * Signature SHA512, provider order, dan gross_amount wajib diverifikasi sebelum upgrade paket.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson<Record<string, unknown>>(request);
    const dashboardUrl = publicUrl(request, "/dashboard");
    const orderId = String(body.order_id ?? "");
    const statusCode = String(body.status_code ?? "");
    const grossAmount = String(body.gross_amount ?? "");
    const signatureKey = String(body.signature_key ?? "");

    if (!orderId || !verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey })) {
      return jsonError("Signature webhook tidak valid.", 401);
    }

    const order = getOrderById(orderId);
    if (!order) return jsonError("Order tidak ditemukan.", 404);
    if (order.provider !== "midtrans") {
      return jsonError("Order ini bukan transaksi Midtrans.", 400);
    }

    const parsedAmount = Math.round(Number(grossAmount));
    if (!Number.isFinite(parsedAmount) || parsedAmount !== order.amountIdr) {
      console.error("[midtrans] amount tidak cocok", orderId, grossAmount, order.amountIdr);
      return jsonError("Nominal transaksi tidak cocok.", 400);
    }

    const next = mapMidtransStatus(String(body.transaction_status ?? ""), String(body.fraud_status ?? ""));
    if (next === "paid") {
      const result = markOrderPaid(orderId);
      if (result && !result.alreadyPaid) {
        const buyer = findUserById(order.userId);
        if (buyer) {
          await sendPaymentSuccessEmail({
            to: buyer.email,
            userName: buyer.name,
            orderId: order.id,
            planId: order.plan,
            amountIdr: order.amountIdr,
            provider: order.provider,
            dashboardUrl,
          });
        }
      }
    } else if (next === "failed" || next === "expired") {
      setOrderStatus(orderId, next);
    }
    return jsonOk({ ok: true });
  } catch (error) {
    return errorToResponse(error);
  }
}
