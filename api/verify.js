// api/verify.js — Vercel serverless proxy
// This function runs on Vercel's server, not in the browser.

const API_CONFIG = {
  sdk_version: "1.1.2",
  api_base_url: "https://api.m3sbcheats.com",
  package_id: 39,
  package_name: "FAKE PROXY",
  token: "dd5e396e5c6e1d838f5f3de09454f5ca57776f97f6f790a75d11d3da5abe",
  hmac_secret: "f979683061aa0842677fa78e0234265fdd1049e3bbd9a1a3fd3914cfab26e1ce",
  signature_version: 3,
  response_signature_version: 4,
  response_key_id: "rs1",
  response_public_key: "cG9ZnwV1veHFvE-0DilDILO6EHGgH0NS1J-bT3KO9rA",
  response_public_keys: {
    rs1: "cG9ZnwV1veHFvE-0DilDILO6EHGgH0NS1J-bT3KO9rA",
    rs2: "X8mO8VvlIQRH29NMKBGhZPUbKzcbhjPJrt11UFijWuA"
  },
  free_version: "package-controlled",
  target_bundle_id: "com.luanobb.app"
};

/* ============================================================
   HMAC-SHA256 using Node.js crypto
   ============================================================ */
import crypto from "crypto";

function hmacSign(message, secret) {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

/* ============================================================
   ENDPOINTS — try common paths
   ============================================================ */
const ENDPOINTS = [
  "/verify",
  "/check",
  "/validate",
  "/api/verify",
  "/api/check",
  "/api/v1/verify",
  "/key/verify",
  "/auth/verify"
];

/* ============================================================
   HANDLER
   ============================================================ */
export default async function handler(req, res) {
  // CORS — allow any origin (since browser calls same origin now)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { key } = req.body;
    if (!key) return res.status(400).json({ valid: false, reason: "No key provided" });

    const timestamp = Math.floor(Date.now() / 1000);
    const payload = `${key}:${timestamp}:${API_CONFIG.package_id}`;
    const signature = hmacSign(payload, API_CONFIG.hmac_secret);

    const body = {
      key: key,
      package_id: API_CONFIG.package_id,
      package_name: API_CONFIG.package_name,
      target_bundle_id: API_CONFIG.target_bundle_id,
      timestamp: timestamp,
      signature: signature,
      sdk_version: API_CONFIG.sdk_version,
      signature_version: API_CONFIG.signature_version
    };

    const headers = {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + API_CONFIG.token,
      "X-Signature": signature,
      "X-Timestamp": String(timestamp),
      "X-Package-Id": String(API_CONFIG.package_id),
      "X-Package-Name": API_CONFIG.package_name,
      "X-SDK-Version": API_CONFIG.sdk_version,
      "X-Signature-Version": String(API_CONFIG.signature_version)
    };

    let lastErr = null;

    for (const path of ENDPOINTS) {
      const url = API_CONFIG.api_base_url + path;

      try {
        const apiRes = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body)
        });

        if (apiRes.status === 404) {
          lastErr = { valid: false, reason: `404 at ${path}` };
          continue;
        }

        const text = await apiRes.text();

        if (!apiRes.ok) {
          return res.status(200).json({
            valid: false,
            reason: `API HTTP ${apiRes.status} at ${path}`,
            raw: text.substring(0, 200)
          });
        }

        let data;
        try { data = JSON.parse(text); }
        catch {
          return res.status(200).json({
            valid: false,
            reason: "Invalid JSON from API",
            raw: text.substring(0, 200)
          });
        }

        // Normalize response
        const valid = data.valid === true || data.success === true ||
                      data.ok === true || data.status === "ok" ||
                      data.status === "success";

        if (!valid) {
          return res.status(200).json({
            valid: false,
            reason: data.reason || data.message || data.error || "Invalid key"
          });
        }

        return res.status(200).json({
          valid: true,
          plan: data.plan || data.package || ("Package " + API_CONFIG.package_id),
          duration: data.duration || 86400000,
          expiresAt: data.expiresAt || data.expires_at ||
                     (Date.now() + (data.duration || 86400000)),
          raw: data
        });

      } catch (err) {
        lastErr = { valid: false, reason: err.message };
      }
    }

    return res.status(200).json(lastErr || { valid: false, reason: "No endpoint responded" });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ valid: false, reason: "Proxy error: " + err.message });
  }
}
