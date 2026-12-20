import { readFile, writeFile } from "fs/promises";
import path from "path";

const KEYS_FILE = path.join(process.cwd(), "data", "keys.json");

const PLANS = {
  "12h": { duration: 12 * 60 * 60 * 1000, prefix: "BLD12H" },
  "1d":  { duration: 1  * 24 * 60 * 60 * 1000, prefix: "BLD1D" },
  "7d":  { duration: 7  * 24 * 60 * 60 * 1000, prefix: "BLD7D" },
  "30d": { duration: 30 * 24 * 60 * 60 * 1000, prefix: "BLD30D" }
};

function randBlock(len) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function generateCode(plan) {
  const prefix = PLANS[plan].prefix;
  return `${prefix}-${randBlock(4)}-${randBlock(4)}-${randBlock(4)}`;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    // ---------- GET: list all keys ----------
    if (req.method === "GET") {
      const data = JSON.parse(await readFile(KEYS_FILE, "utf-8"));
      const counts = { "12h": 0, "1d": 0, "7d": 0, "30d": 0 };
      const used = { "12h": 0, "1d": 0, "7d": 0, "30d": 0 };
      const blocked = { "12h": 0, "1d": 0, "7d": 0, "30d": 0 };
      const now = Date.now();

      for (const k of data.keys) {
        if (counts[k.plan] !== undefined) counts[k.plan]++;
        if (k.blocked) blocked[k.plan]++;
        else if (k.usedBy && k.activatedAt && now < k.activatedAt + k.duration) used[k.plan]++;
      }

      return res.status(200).json({
        total: data.keys.length,
        counts,
        used,
        blocked,
        keys: data.keys
      });
    }

    // ---------- POST: generate new keys ----------
    if (req.method === "POST") {
      const { plan, quantity } = req.body;

      if (!plan || !PLANS[plan]) {
        return res.status(400).json({ error: "Invalid plan. Use: 12h, 1d, 7d, 30d" });
      }
      const qty = parseInt(quantity);
      if (!qty || qty < 1 || qty > 100) {
        return res.status(400).json({ error: "Quantity must be 1–100" });
      }

      const data = JSON.parse(await readFile(KEYS_FILE, "utf-8"));
      const now = Date.now();
      const newKeys = [];

      for (let i = 0; i < qty; i++) {
        let code, tries = 0;
        do {
          code = generateCode(plan);
          tries++;
        } while (data.keys.some(k => k.code === code) && tries < 20);

        newKeys.push({
          code,
          plan,
          duration: PLANS[plan].duration,
          createdAt: now,
          usedBy: null,
          blocked: false,
          activatedAt: null
        });
      }

      data.keys.push(...newKeys);
      await writeFile(KEYS_FILE, JSON.stringify(data, null, 2));

      return res.status(200).json({
        success: true,
        generated: qty,
        plan,
        newKeys
      });
    }

    // ---------- PATCH: block / unblock / reset ----------
    if (req.method === "PATCH") {
      const { key, action } = req.body;
      if (!key || !action) {
        return res.status(400).json({ error: "key and action required" });
      }

      const data = JSON.parse(await readFile(KEYS_FILE, "utf-8"));
      const found = data.keys.find(k => k.code === key.trim().toUpperCase());

      if (!found) return res.status(404).json({ error: "Key not found" });

      if (action === "block") {
        found.blocked = true;
      } else if (action === "unblock") {
        found.blocked = false;
      } else if (action === "reset") {
        // Reset usage — key becomes unused again
        found.usedBy = null;
        found.activatedAt = null;
        found.blocked = false;
      } else {
        return res.status(400).json({ error: "Unknown action. Use: block, unblock, reset" });
      }

      await writeFile(KEYS_FILE, JSON.stringify(data, null, 2));
      return res.status(200).json({ success: true, action, key: found.code });
    }

    return res.status(405).json({ error: "Method not allowed" });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error: " + err.message });
  }
}
