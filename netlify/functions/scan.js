const json = (statusCode, obj) => ({ statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  try {
    const token = (event.headers.authorization || "").replace(/^Bearer /i, "");
    if (!token) return json(401, { error: "login" });
    const v = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${process.env.FIREBASE_API_KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }),
    });
    if (!v.ok) return json(401, { error: "login" });
    const { images, prompt } = JSON.parse(event.body || "{}");
    if (!Array.isArray(images) || !images.length || images.length > 4 || typeof prompt !== "string") return json(400, { error: "bad input" });
    const content = images.map((d) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: String(d).split(",")[1] } }));
    content.push({ type: "text", text: prompt });
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.MODEL || "claude-sonnet-5-5", max_tokens: 1500, messages: [{ role: "user", content }] }),
    });
    if (!r.ok) return json(502, { error: "ai", status: r.status });
    const d = await r.json();
    return json(200, { text: (d.content || []).map((c) => c.text || "").join("") });
  } catch (e) {
    return json(500, { error: "server" });
  }
};
