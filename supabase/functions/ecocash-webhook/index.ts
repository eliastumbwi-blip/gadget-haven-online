import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Content-Type": "application/json",
};

serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  // EcoCash payment state is confirmed by an authenticated server-side transaction lookup.
  // Never trust a public callback payload to mark an order as paid.
  return new Response(JSON.stringify({
    success: false,
    error: "EcoCash payment notifications are not accepted; use transaction status verification.",
  }), { status: 410, headers });
});
