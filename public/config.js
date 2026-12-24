// Fynero runtime config. Fill the quotes with YOUR OWN values (see docs/SELF_HOSTING.md, step 4), commit, redeploy.
// These are PUBLIC values by design. NEVER paste a "service_role" key, database password, push private key,
// CRON_SECRET or captcha secret here or anywhere else in this repository.
// (The name NEOCARD_CONFIG is historical; leave it.)
window.NEOCARD_CONFIG = {
  supabaseUrl: "",        // e.g. https://abcdxyz.supabase.co
  supabaseAnonKey: "",    // the "anon / publishable" key
  vapidPublicKey: "",     // optional: push notifications (PUBLIC key only)
  captchaSiteKey: "",     // optional: Cloudflare Turnstile or hCaptcha SITE key
  captchaProvider: "turnstile", // "turnstile" or "hcaptcha"
  passkeys: false         // optional
};
