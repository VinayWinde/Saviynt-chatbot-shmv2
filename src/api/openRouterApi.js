

// Replace your existing file content with this
export async function openRouterCall(systemPrompt, userMsg) {
  const apiKey = import.meta.env.VITE_OPENROUTER_API_KEY;
  const model = import.meta.env.VITE_OPENROUTER_MODEL || "google/gemini-2.0-flash-exp:free";

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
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

  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

// Add this helper at the bottom
export const extractSQL = (text) => {
  const match = text.match(/```sql\n?([\s\S]*?)\n?```/) || text.match(/```\n?([\s\S]*?)\n?```/);
  return match ? match[1].trim() : text.replace(/`/g, "").trim();
};