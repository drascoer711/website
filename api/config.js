import { sendJson } from "../lib/api-response.js";

export default function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabasePublicKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
  const validSupabaseUrl = /^https:\/\/[a-zA-Z0-9.-]+$/.test(supabaseUrl);

  return sendJson(response, 200, {
    supabaseUrl: validSupabaseUrl ? supabaseUrl : null,
    supabasePublicKey: validSupabaseUrl && supabasePublicKey ? supabasePublicKey : null,
    supabaseConfigured: Boolean(validSupabaseUrl && supabasePublicKey),
  });
}
