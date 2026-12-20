import { readFile, writeFile } from "fs/promises";
import path from "path";

const KEYS_FILE = path.join(process.cwd(), "data", "keys.json");

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { key, deviceId } = req.body;
    if (!key || typeof key !== "string") {
      return res.status(400).json({ valid: false, reason: "No key provided" });
    }
    if (!deviceId || typeof deviceId !== "string") {
      return res.status(400).json({ valid: false, reason: "No device ID provided" });
    }

    const data = JSON.parse(await readFile(KEYS_FILE, "utf-8"));
    const cleanKey = key.trim().toUpperCase();
    const found = data.keys.find(k => k.code === cleanKey);

    if (!found) {
      return res.status(200).json({ valid: false, reason: "Key invalid. Not found." });
    }

    if (found.blocked) {
      return res.status(200).json({ valid: false, reason: "Key is blocked." });
    }

    // Device check
    if (found.usedBy && found.usedBy !== deviceId) {
      return res.status(200).json({
        valid: false,
        reason: "Key already used on another device."
      });
    }

    // First use → activate
    if (!found.usedBy) {
      found.usedBy = deviceId;
      found.activatedAt = Date.now();
      await writeFile(KEYS_FILE, JSON.stringify(data, null, 2));
    }

    // Check expiration
    const expiresAt = found.activatedAt + found.duration;
    if (Date.now() >= expiresAt) {
      return res.status(200).json({ valid: false, reason: "Key expired." });
    }

    return res.status(200).json({
      valid: true,
      plan: found.plan,
      duration: found.duration,
      expiresAt,
      remaining: expiresAt - Date.now()
    });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ valid: false, reason: "Server error" });
  }
}
