// Student portal settings.
//
// Fill these in from Supabase: Project Settings > API.
//   SUPABASE_URL      = "Project URL"
//   SUPABASE_ANON_KEY = the "anon" / "publishable" key (safe to be public; the
//                       database's row-level security is what keeps data private).
// NEVER put the "service_role" / "secret" key here.
//
// While these are empty, the portal pages show "being set up" and do nothing.
window.PORTAL_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Sign the person out after this many minutes with no activity.
  IDLE_SIGN_OUT_MINUTES: 60
};
