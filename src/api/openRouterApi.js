export async function openRouterCall(systemPrompt, userMsg) {
  const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY;
  const model = import.meta.env.VITE_OPENROUTER_MODEL || "google/gemini-2.0-flash-exp:free";

  // SAFETY CHECK: Ensure key exists before fetching
  if (!apiKey) {
    console.error("VITE_OPENROUTER_API_KEY is not defined in Environment Variables");
    return "";
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Added .trim() to ensure Vercel doesn't pass accidental whitespace
      "Authorization": `Bearer ${apiKey.trim()}`, 
      // REQUIRED for CORS: Tells OpenRouter which site is calling
      "HTTP-Referer": window.location.origin, 
      "X-Title": "SaviyntBot",
      "X-OpenRouter-Title": "SaviyntBot"
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMsg }
      ]
    })
  });

  // Handle non-200 responses (like the 402 Payment Required)
  if (!res.ok) {
    const errorData = await res.json();
    console.error("OpenRouter Production Error:", errorData);
    return "";
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

// Keep your existing helper logic
export const extractSQL = (text) => {
  const match = text.match(/```sql\n?([\s\S]*?)\n?```/) || text.match(/```\n?([\s\S]*?)\n?```/);
  return match ? match[1].trim() : text.replace(/`/g, "").trim();
};