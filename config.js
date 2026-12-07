/* ==========================================================
   DOOBA TASTY BLENDS - config.js
   The ONE place for the Supabase key and shop settings.
   index.html and set-password.html both read from here, so the
   key can never be different on two pages again.
   Publishable keys are safe in the browser. NEVER put a
   service-role or secret key in this file.
========================================================== */

window.DOOBA_CONFIG = {
  SUPABASE_URL: "https://ydzsvrdjjttwlvhhebvp.supabase.co",
  SUPABASE_KEY: "sb_publishable_PQFqH-EFOmJ80MBxXUVVpA_pUnxs-uO",
  WHATSAPP_NUMBER: "2348126380418",      // change the WhatsApp number here only
  STAFF_FUNCTION_NAME: "manage-staff2"   // must match Supabase > Edge Functions
};
