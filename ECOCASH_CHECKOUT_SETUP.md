# EcoCash checkout setup

The checkout supports direct EcoCash payments and PesePay. PayPal is no longer offered.

## EcoCash secrets

In Supabase, open the Gadget Genie project → **Edge Functions → Secrets** and add:

- `ECOCASH_API_USERNAME`
- `ECOCASH_API_PASSWORD`
- `ECOCASH_MERCHANT_CODE`
- `ECOCASH_MERCHANT_PIN` — the merchant API PIN, not the customer's EcoCash PIN
- `ECOCASH_MERCHANT_NUMBER`

For sandbox, the function defaults to EcoCash's sandbox API base URL. Set these optional values if EcoCash issued them:

- `ECOCASH_API_BASE_URL` — production URL only after EcoCash approves production access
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
