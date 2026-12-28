// Screenshot scanner. The Gemini key stays here as an environment variable.
const reply = (status, body) => Response.json(body, { status });

export default async (req) => {
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return reply(500, { error: "Netlify-তে GEMINI_API_KEY সেট করা নেই" });

  let body;
  try { body = await req.json(); } catch { return reply(400, { error: "ভুল অনুরোধ" }); }
  const teams = Array.isArray(body?.teams) ? body.teams.slice(0, 30) : [];
  const images = Array.isArray(body?.images) ? body.images.slice(0, 2) : [];
  if (!teams.length || !images.length || !images.every((s) => typeof s === "string"))
    return reply(400, { error: "টিম বা স্ক্রিনশট নেই" });

  const lines = teams.map((t) =>
    String(t?.name ?? "").slice(0, 60) + ": " +
    (Array.isArray(t?.players) ? t.players : []).slice(0, 8).map((p) => String(p).slice(0, 40)).join(", ")
  ).join("\n");

  const prompt = `These screenshots show the result of ONE Free Fire match (together they cover all teams). They list rank, player names and kills per player.
Teams and their players:
${lines}

MATCHING RULE: the player tags in the screenshots will NOT all match the list. If even ONE player name in a screenshot squad matches a player of a listed team (names may be cut off or slightly different), the WHOLE squad shown under that rank belongs to that listed team. Each rank is one squad of up to 4 players: take ALL players of that squad and include every one of their kills. A team's position is the rank shown for its squad. A team's kills is the list of all its squad members' kills joined by +, one number per player, including 0s, e.g. 3+2+1+0. Combine the screenshots. Reply ONLY with a JSON array in this shape: [{"team":"exact team name from the list","position":1,"kills":"3+2+1+0"}]. Skip teams you cannot find.`;

  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: prompt },
          ...images.map((data) => ({ inline_data: { mime_type: "image/jpeg", data } })),
        ] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    }
  );

  if (!res.ok) {
    console.error("Gemini", res.status, await res.text());
    const msg = res.status === 429
      ? "AI-এর লিমিট শেষ, একটু পরে চেষ্টা করুন"
      : `AI সমস্যা (${res.status})`;
    return reply(502, { error: msg });
  }

  const out = await res.json();
  const text = (out.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  try { return reply(200, { results: JSON.parse(text) }); }
  catch { return reply(502, { error: "AI-এর উত্তর বোঝা যায়নি, আবার চেষ্টা করুন" }); }
};

export const config = {
  path: "/api/scan",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
