export async function suggest({ selection, prompt }, env) {
  const {
    AI_PROVIDER: provider,
    AI_MODEL: model,
    AI_URL: url,
    AI_TOKEN: token,
  } = env;
  if (!url || !model || !["llama", "ollama"].includes(provider))
    throw Error("Disabled");
  const ollama = provider === "ollama";
  const messages = [
    {
      role: "system",
      content:
        "Edit the supplied passage according to the instruction. Return only replacement Markdown.",
    },
    { role: "user", content: JSON.stringify({ prompt, selection }) },
  ];
  const response = await fetch(
    url.replace(/\/$/, "") + (ollama ? "/api/chat" : "/v1/chat/completions"),
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        ...(ollama ? { options: { num_predict: 2048 } } : { max_tokens: 2048 }),
      }),
    },
  );
  if (!response.ok) throw Error("Inference failed");
  const data = await response.json();
  if (
    (ollama ? data.done_reason : data.choices?.[0]?.finish_reason) === "length"
  )
    throw Error("Truncated output");
  const result = ollama
    ? data.message?.content
    : data.choices?.[0]?.message?.content;
  if (typeof result !== "string" || !result.trim() || result.length > 50000)
    throw Error("Invalid response");
  return result.trim();
}
