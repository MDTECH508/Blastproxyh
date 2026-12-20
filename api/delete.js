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
    const { key } = req.body;
    if (!key) return res.status(400).json({ error: "No key provided" });

    const data = JSON.parse(await readFile(KEYS_FILE, "utf-8"));
    const before = data.keys.length;
    data.keys = data.keys.filter(k => k.code !== key.trim().toUpperCase());
    if (before === data.keys.length) {
      return res.status(404).json({ error: "Key not found" });
    }

    await writeFile(KEYS_FILE, JSON.stringify(data, null, 2));
    return res.status(200).json({ success: true, deleted: key });

  } catch (err) {
    return res.status(500).json({ error: "Server error: " + err.message });
  }
}
