# EcoCash checkout setup

The checkout supports direct EcoCash payments and PesePay. PayPal is no longer offered.

## EcoCash secrets

In Supabase, open the Gadget Genie project → **Edge Functions → Secrets** and add:

- `ECOCASH_API_USERNAME`
- `ECOCASH_API_PASSWORD`
- `ECOCASH_MERCHANT_CODE`
- `ECOCASH_MERCHANT_PIN` — the merchant API PIN, not the customer's EcoCash PIN
- `ECOCASH_MERCHANT_NUMBER`

For live payments, also set `ECOCASH_API_BASE_URL` to the production base URL issued by EcoCash. If this secret is missing, the function uses the sandbox endpoint. Use credentials from the same environment as the endpoint.

Set these optional values if EcoCash issued them:

- `ECOCASH_TERMINAL_ID`
- `ECOCASH_LOCATION`
- `ECOCASH_MERCHANT_NAME`
- `ECOCASH_SUPER_MERCHANT_NAME`

The existing `ECOCASH_API_KEY` secret is not used by this Online Payments API. EcoCash specifies HTTP Basic credentials (username and password). Never put these values in the frontend or send them in chat.

EcoCash production access requires a registered merchant, sandbox testing, and EcoCash approval. Keep the sandbox URL until EcoCash provides production credentials and endpoint.

## Deploy the payment functions

From the repository root in PowerShell, deploy both updated functions to the linked Gadget Genie project:

```powershell
npx.cmd supabase functions deploy ecocash-payment --project-ref ktpxqjyfguxckdzlqwai
npx.cmd supabase functions deploy ecocash-webhook --project-ref ktpxqjyfguxckdzlqwai
```

The checkout stores the order's EcoCash number, charges the order total calculated from saved products and shipping, then confirms the order only after a matching EcoCash success response or status lookup.

## How payment confirmation works

`ecocash-payment` confirms the order only after a matching successful charge response or an authenticated server-side status lookup. The deployed `ecocash-webhook` endpoint deliberately rejects payment notifications with HTTP 410. It does not confirm orders and should not be registered as a production callback.

## Go-live checklist

- Verify all six production secrets are present in the online shop project. Confirm the base URL and credentials belong to the approved production merchant.
- Confirm both functions are deployed. An HTTP 200 response to an OPTIONS request confirms reachability only.
- Using a controlled checkout, confirm the correct phone receives a prompt for the expected USD total. Approve it on the phone and verify the payment is marked paid and the corresponding order is confirmed.
- Check a decline and a timeout. Verify the order remains unpaid while EcoCash reports a pending or failed payment. Check the existing payment status before retrying an uncertain charge.
- Confirm PesePay remains available as a separate checkout option.
