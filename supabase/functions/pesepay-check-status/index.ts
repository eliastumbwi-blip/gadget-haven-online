import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Raw TLS HTTP client to bypass Deno's strict HTTP parser
async function rawHttpGet(
  hostname: string,
  path: string,
  headers: Record<string, string>
): Promise<{ status: number; body: string }> {
  const conn = await Deno.connectTls({ hostname, port: 443 });

  try {
    const headerLines = Object.entries(headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join("\r\n");

    const httpRequest = [
      `GET ${path} HTTP/1.1`,
      `Host: ${hostname}`,
      headerLines,
      "Connection: close",
      "",
      "",
    ].join("\r\n");

    await conn.write(new TextEncoder().encode(httpRequest));

    const chunks: Uint8Array[] = [];
    const buf = new Uint8Array(8192);
    try {
      while (true) {
        const n = await conn.read(buf);
        if (n === null) break;
        chunks.push(buf.slice(0, n));
      }
    } catch {
      // Connection closed
    }

    const fullResponse = new TextDecoder().decode(
      chunks.reduce((acc, chunk) => {
        const merged = new Uint8Array(acc.length + chunk.length);
        merged.set(acc);
        merged.set(chunk, acc.length);
        return merged;
      }, new Uint8Array(0))
    );

    const headerEnd = fullResponse.indexOf("\r\n\r\n");
    const headerSection = fullResponse.substring(0, headerEnd);
    const statusLine = headerSection.split("\r\n")[0];
    const statusMatch = statusLine.match(/HTTP\/\d\.\d\s+(\d+)/);
    const status = statusMatch ? parseInt(statusMatch[1]) : 0;

    let responseBody = fullResponse.substring(headerEnd + 4);

    if (headerSection.toLowerCase().includes("transfer-encoding: chunked")) {
      responseBody = decodeChunked(responseBody);
    }

    return { status, body: responseBody };
  } finally {
    conn.close();
  }
}

function decodeChunked(data: string): string {
  let result = "";
  let remaining = data;

  while (remaining.length > 0) {
    const lineEnd = remaining.indexOf("\r\n");
    if (lineEnd === -1) break;

    const chunkSizeHex = remaining.substring(0, lineEnd).trim();
    const chunkSize = parseInt(chunkSizeHex, 16);

    if (isNaN(chunkSize) || chunkSize === 0) break;

    const chunkData = remaining.substring(lineEnd + 2, lineEnd + 2 + chunkSize);
    result += chunkData;
    remaining = remaining.substring(lineEnd + 2 + chunkSize + 2);
  }

  return result;
}

async function decryptPayload(encryptedBase64: string, encryptionKey: string): Promise<any> {
  const keyBytes = new TextEncoder().encode(encryptionKey);
  const iv = keyBytes.slice(0, 16);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-CBC" },
    false,
    ["decrypt"]
  );

  const binary = atob(encryptedBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-CBC", iv },
    cryptoKey,
    bytes
  );

  const decoded = new TextDecoder().decode(decrypted);
  return JSON.parse(decoded);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const rawIntegrationKey = Deno.env.get("PESEPAY_INTEGRATION_KEY");
    const rawEncryptionKey = Deno.env.get("PESEPAY_ENCRYPTION_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey || !rawIntegrationKey || !rawEncryptionKey) {
      throw new Error("PesePay or Supabase credentials are not configured");
    }

    const integrationKey = rawIntegrationKey.replace(/[^\x20-\x7E]/g, "").trim();
    const encryptionKey = rawEncryptionKey.replace(/[^\x20-\x7E]/g, "").trim();
    const authorization = req.headers.get("Authorization") || "";
    const bearerToken = authorization.replace(/^Bearer\s+/i, "").trim();
    const internalCall = bearerToken === serviceRoleKey;
    if (!internalCall && !authorization) return json({ success: false, error: "Unauthorized" }, 401);

    const { referenceNumber, orderDbId } = await req.json();
    if (typeof referenceNumber !== "string" || !referenceNumber.trim() || !orderDbId) {
      return json({ success: false, error: "referenceNumber and orderDbId are required" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: payment, error: paymentError } = await admin
      .from("payment_records")
      .select("id, order_id, amount, status")
      .eq("payment_reference", referenceNumber.trim())
      .maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment || payment.order_id !== orderDbId) {
      return json({ success: false, error: "Payment reference does not match this order" }, 404);
    }

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("id, user_id, total_amount, status, payment_method")
      .eq("id", payment.order_id)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order || order.payment_method !== "pesepay") {
      return json({ success: false, error: "PesePay order not found" }, 404);
    }

    if (!internalCall) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data: authData, error: authError } = await userClient.auth.getUser();
      if (authError || !authData.user || authData.user.id !== order.user_id) {
        return json({ success: false, error: "You cannot check this order" }, 403);
      }
    }

    const pesepayMode = Deno.env.get("PESEPAY_MODE") || "sandbox";
    const isLive = pesepayMode === "live";
    const hostname = isLive ? "api.pesepay.com" : "api.test.sandbox.pesepay.com";
    const path = isLive
      ? `/api/payments-engine/v1/payments/check-payment?referenceNumber=${encodeURIComponent(referenceNumber)}`
      : `/payments-engine/v1/payments/check-payment?referenceNumber=${encodeURIComponent(referenceNumber)}`;

    let responseData: any;
    if (isLive) {
      const rawResponse = await rawHttpGet(hostname, path, {
        Authorization: integrationKey, "Content-Type": "application/json",
      });
      if (rawResponse.status < 200 || rawResponse.status >= 300) {
        throw new Error(`PesePay API error (${rawResponse.status})`);
      }
      responseData = JSON.parse(rawResponse.body);
    } else {
      const response = await fetch(`https://${hostname}${path}`, {
        headers: { Authorization: integrationKey, "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error(`PesePay API error (${response.status})`);
      responseData = await response.json();
    }

    if (!responseData?.payload || typeof responseData.payload !== "string") {
      throw new Error("Invalid PesePay status response");
    }
    const transactionData = await decryptPayload(responseData.payload, encryptionKey);
    if (transactionData.referenceNumber !== referenceNumber) {
      throw new Error("PesePay returned a different payment reference");
    }

    const status = String(transactionData.transactionStatus || "").toUpperCase();
    const verifiedAmount = Number(transactionData.amountDetails?.amount);
    const verifiedCurrency = String(transactionData.amountDetails?.currencyCode || "").toUpperCase();
    const expectedAmount = Number(payment.amount);
    const orderAmount = Number(order.total_amount);

    if (status === "SUCCESS") {
      if (!Number.isFinite(verifiedAmount) ||
          Math.abs(verifiedAmount - expectedAmount) > 0.01 ||
          Math.abs(verifiedAmount - orderAmount) > 0.01 ||
          verifiedCurrency !== "USD") {
        console.error("PesePay amount/currency mismatch for reference:", referenceNumber);
        return json({ success: false, error: "Payment details did not match the order. Contact support." }, 409);
      }

      const { error: paidError } = await admin.from("payment_records")
        .update({ status: "paid" }).eq("id", payment.id).neq("status", "paid");
      if (paidError) throw paidError;

      const { error: orderUpdateError } = await admin.from("orders")
        .update({ status: "confirmed" }).eq("id", order.id).neq("status", "confirmed");
      if (orderUpdateError) throw orderUpdateError;
    } else if (status === "FAILED" || status === "CANCELLED") {
      const localStatus = status === "CANCELLED" ? "cancelled" : "failed";
      const { error: paymentUpdateError } = await admin.from("payment_records")
        .update({ status: localStatus }).eq("id", payment.id).neq("status", "paid");
      if (paymentUpdateError) throw paymentUpdateError;

      const { error: orderUpdateError } = await admin.from("orders")
        .update({ status: "cancelled" }).eq("id", order.id).neq("status", "confirmed");
      if (orderUpdateError) throw orderUpdateError;
    }

    return json({
      success: true,
      status,
      data: transactionData,
      order: { id: order.id, total_amount: order.total_amount, payment_method: order.payment_method },
    });
  } catch (error) {
    console.error("PesePay status check error:", error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : "Unable to verify payment",
    }, 500);
  }
});
