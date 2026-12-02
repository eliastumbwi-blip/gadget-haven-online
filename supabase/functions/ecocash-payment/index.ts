import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function normalizeZimbabweNumber(input: string): string | null {
  let value = input.replace(/[\s()-]/g, "");
  if (value.startsWith("+263")) value = value.slice(4);
  else if (value.startsWith("263")) value = value.slice(3);
  else if (value.startsWith("0")) value = value.slice(1);
  return /^7\d{8}$/.test(value) ? value : null;
}

function isPaid(data: any): boolean {
  return data?.responseCode === "00" &&
    String(data?.transactionOperationStatus || "").toLowerCase() === "charged";
}

function isFailed(data: any): boolean {
  const status = String(data?.transactionOperationStatus || "").toLowerCase();
  return status === "failed" || status === "declined" || status === "rejected" ||
    (data?.responseCode && data.responseCode !== "00");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ success: false, error: "Sign in to pay for this order" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json({ success: false, error: "Payment service is not configured" }, 503);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) return json({ success: false, error: "Your session has expired. Sign in again." }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json();
    const action = body?.action;
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    if (!orderId) return json({ success: false, error: "Order ID is required" }, 400);

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("id,user_id,total_amount,status,shipping_method,customer_phone")
      .eq("id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (orderError || !order) return json({ success: false, error: "Order not found" }, 404);

    const baseUrl = (Deno.env.get("ECOCASH_API_BASE_URL") ||
      "https://developers.ecocash.co.zw/sandbox/payment/v1").replace(/\/$/, "");
    const username = Deno.env.get("ECOCASH_API_USERNAME");
    const password = Deno.env.get("ECOCASH_API_PASSWORD");
    const merchantCode = Deno.env.get("ECOCASH_MERCHANT_CODE");
    const merchantPin = Deno.env.get("ECOCASH_MERCHANT_PIN");
    const merchantNumber = Deno.env.get("ECOCASH_MERCHANT_NUMBER");
    const terminalId = Deno.env.get("ECOCASH_TERMINAL_ID") || "WEB";
    const location = Deno.env.get("ECOCASH_LOCATION") || "Gokwe";
    const merchantName = Deno.env.get("ECOCASH_MERCHANT_NAME") || "GadgetGenie";
    const superMerchantName = Deno.env.get("ECOCASH_SUPER_MERCHANT_NAME") || "ECOCASH";

    if (!username || !password || !merchantCode || !merchantPin || !merchantNumber) {
      return json({ success: false, error: "EcoCash credentials are not configured yet" }, 503);
    }

    const basicAuth = "Basic " + btoa(username + ":" + password);
    const updateOrderPaid = async (providerReference: string) => {
      const { error } = await admin.from("orders").update({
        status: "confirmed",
        payment_reference: providerReference,
        updated_at: new Date().toISOString(),
      }).eq("id", order.id).eq("user_id", user.id);
      if (error) throw new Error("Could not update paid order");
    };

    if (action === "status") {
      const { data: payment, error: paymentError } = await admin
        .from("payment_records")
        .select("payment_reference,amount,status")
        .eq("order_id", order.id)
        .eq("payment_method", "ecocash")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (paymentError || !payment) return json({ success: false, error: "EcoCash payment was not found" }, 404);
      if (payment.status === "paid") return json({ success: true, status: "paid", reference: payment.payment_reference });
      if (payment.status === "failed" || payment.status === "cancelled") {
        return json({ success: true, status: "failed", reference: payment.payment_reference });
      }

      const phone = normalizeZimbabweNumber(String(order.customer_phone || ""));
      if (!phone) return json({ success: false, error: "The order has no valid EcoCash number" }, 400);
      const lookupUrl = `${baseUrl}/${encodeURIComponent(phone)}/transactions/amount/${encodeURIComponent(payment.payment_reference)}`;
      const providerResponse = await fetch(lookupUrl, {
        method: "GET",
        headers: { Authorization: basicAuth, Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      const result = await providerResponse.json().catch(() => ({}));
      if (!providerResponse.ok) {
        // A lookup can briefly return not-found while EcoCash is still processing.
        return json({ success: true, status: "pending", reference: payment.payment_reference });
      }
      if (result.clientCorrelator !== payment.payment_reference || result.endUserId !== phone) {
        return json({ success: false, error: "EcoCash status could not be matched to this order" }, 502);
      }

      if (isPaid(result)) {
        const { error: updateError } = await admin.from("payment_records").update({
          status: "paid",
          updated_at: new Date().toISOString(),
        }).eq("payment_reference", payment.payment_reference).eq("order_id", order.id);
        if (updateError) throw new Error("Could not save payment confirmation");
        await updateOrderPaid(String(result.ecocashReference || payment.payment_reference));
        return json({ success: true, status: "paid", reference: payment.payment_reference, providerReference: result.ecocashReference });
      }
      if (isFailed(result)) {
        await admin.from("payment_records").update({
          status: "failed",
          updated_at: new Date().toISOString(),
        }).eq("payment_reference", payment.payment_reference).eq("order_id", order.id);
        return json({ success: true, status: "failed", reference: payment.payment_reference });
      }
      return json({ success: true, status: "pending", reference: payment.payment_reference });
    }

    if (action !== "initiate") return json({ success: false, error: "Unsupported payment action" }, 400);
    if (order.status !== "pending") return json({ success: false, error: "This order is no longer awaiting payment" }, 409);

    const phone = normalizeZimbabweNumber(String(body?.phoneNumber || ""));
    if (!phone) return json({ success: false, error: "Enter a valid Zimbabwe EcoCash number, such as 0771234567" }, 400);

    const { data: items, error: itemsError } = await admin
      .from("order_items")
      .select("product_id,quantity")
      .eq("order_id", order.id);
    if (itemsError || !items?.length) return json({ success: false, error: "Order items could not be verified" }, 400);

    const productIds = [...new Set(items.map((item: any) => item.product_id))];
    const { data: products, error: productsError } = await admin
      .from("products")
      .select("id,price")
      .in("id", productIds);
    if (productsError || !products || products.length !== productIds.length) {
      return json({ success: false, error: "Some products in this order are unavailable" }, 409);
    }
    const prices = new Map<string, number>(products.map((product: any) => [String(product.id), Number(product.price)] as [string, number]));
    const subtotal = items.reduce((sum: number, item: any) => {
      const unitPrice = prices.get(String(item.product_id));
      const quantity = Number(item.quantity);
      if (!Number.isFinite(unitPrice) || !Number.isInteger(quantity) || quantity < 1) {
        throw new Error("Order contains invalid item details");
      }
      return sum + unitPrice * quantity;
    }, 0);
    const shipping = order.shipping_method === "shipping" ? 5 : 0;
    const verifiedAmount = Math.round((subtotal * 1.02 + shipping) * 100) / 100;
    if (!Number.isFinite(Number(order.total_amount)) ||
        Math.abs(Number(order.total_amount) - verifiedAmount) > 0.01) {
      return json({ success: false, error: "The order total changed. Please return to checkout and refresh it." }, 409);
    }
    if (verifiedAmount < 1 || verifiedAmount > 10000) {
      return json({ success: false, error: "The order amount is outside EcoCash's supported range" }, 400);
    }

    const correlator = `GG${Date.now()}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const { error: insertError } = await admin.from("payment_records").insert({
      order_id: order.id,
      payment_reference: correlator,
      amount: verifiedAmount,
      payment_method: "ecocash",
      status: "pending",
    });
    if (insertError) {
      return json({ success: false, error: "A payment attempt already exists or could not be recorded. Please refresh and retry." }, 409);
    }

    await admin.from("orders").update({
      payment_method: "ecocash",
      customer_phone: String(body.phoneNumber).trim(),
    }).eq("id", order.id).eq("user_id", user.id);

    const providerPayload = {
      clientCorrelator: correlator,
      referenceCode: correlator,
      tranType: "MER",
      endUserId: phone,
      paymentAmount: {
        charginginformation: {
          amount: Number(verifiedAmount.toFixed(2)),
          currency: "USD",
          description: `GadgetGenie Order ${order.id}`,
        },
        chargeMetaData: {
          channel: "WEB",
          purchaseCategoryCode: "Online Payment",
          onBeHalfOf: "ECOCASH",
        },
      },
      merchantCode,
      merchantPin,
      merchantNumber,
      countryCode: "ZW",
      terminalID: terminalId,
      location,
      superMerchantName,
      merchantName,
    };

    let providerResponse: Response;
    try {
      providerResponse = await fetch(`${baseUrl}/transactions/amount/`, {
        method: "POST",
        headers: { Authorization: basicAuth, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(providerPayload),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      // A network timeout is ambiguous: the customer may already have received the PIN prompt.
      return json({ success: true, status: "pending", reference: correlator });
    }
    const result = await providerResponse.json().catch(() => ({}));
    if (!providerResponse.ok) {
      await admin.from("payment_records").update({
        status: "failed",
        updated_at: new Date().toISOString(),
      }).eq("payment_reference", correlator).eq("order_id", order.id);
      return json({ success: false, error: `EcoCash could not start the payment (HTTP ${providerResponse.status}). Check the EcoCash credentials and try again.` }, 502);
    }

    if (result.clientCorrelator !== correlator || result.endUserId !== phone || result.referenceCode !== correlator) {
      // Do not treat an ambiguous provider response as a payment failure or success.
      return json({ success: true, status: "pending", reference: correlator });
    }

    if (isPaid(result)) {
      await admin.from("payment_records").update({
        status: "paid",
        updated_at: new Date().toISOString(),
      }).eq("payment_reference", correlator).eq("order_id", order.id);
      await updateOrderPaid(String(result.ecocashReference || correlator));
      return json({ success: true, status: "paid", reference: correlator, providerReference: result.ecocashReference });
    }

    if (isFailed(result)) {
      await admin.from("payment_records").update({
        status: "failed",
        updated_at: new Date().toISOString(),
      }).eq("payment_reference", correlator).eq("order_id", order.id);
      return json({ success: false, status: "failed", error: "EcoCash did not approve the payment. Please check your phone and try again." }, 402);
    }

    return json({ success: true, status: "pending", reference: correlator });
  } catch (error) {
    console.error("EcoCash payment error:", error instanceof Error ? error.message : "Unknown error");
    return json({ success: false, error: "EcoCash payment could not be processed. Please try again." }, 500);
  }
});
