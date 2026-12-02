import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const integrationKey = (Deno.env.get("PESEPAY_INTEGRATION_KEY") || "").replace(/[^\x20-\x7E]/g, "").trim();
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!integrationKey || !supabaseUrl || !serviceRoleKey) throw new Error("PesePay callback configuration is incomplete");

    // PesePay sends the integration key directly, not as a Bearer token.
    if ((req.headers.get("Authorization") || "").trim() !== integrationKey) {
      return new Response("", { status: 401, headers: corsHeaders });
    }

    // Treat callback JSON only as a notification. Verify the transaction with PesePay.
    const body = await req.json();
    const referenceNumber = body?.referenceNumber;
    if (typeof referenceNumber !== "string" || !referenceNumber.trim()) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: payment, error } = await admin.from("payment_records")
      .select("order_id, status")
      .eq("payment_reference", referenceNumber.trim())
      .maybeSingle();
    if (error) throw error;

    // Ignore unknown references and repeated deliveries.
    if (!payment || payment.status === "paid") {
      return new Response(JSON.stringify({ received: true }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const verificationResponse = await fetch(`${supabaseUrl}/functions/v1/pesepay-check-status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ referenceNumber: referenceNumber.trim(), orderDbId: payment.order_id }),
    });
    const verification = await verificationResponse.json();
    if (!verificationResponse.ok || !verification?.success) {
      console.error("PesePay callback verification incomplete:", verification?.error || verificationResponse.status);
      return new Response(JSON.stringify({ received: true, verified: false }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ received: true, verified: true, status: verification.status }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("PesePay result processing error:", error);
    return new Response(JSON.stringify({ received: true }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
