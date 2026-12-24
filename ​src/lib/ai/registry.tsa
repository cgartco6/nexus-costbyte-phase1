export type ProviderId =
  | "openai"
  | "gemini"
  | "anthropic"
  | "deepseek"
  | "xai"
  | "ollama";

export interface ProviderCapabilities {
  id: ProviderId;
  label: string;
  configured: boolean;
  text: boolean;
  image: boolean;
  video: boolean;
}

export function getProviderRegistry(): Record<ProviderId, ProviderCapabilities> {
  return {
    openai: {
      id: "openai",
      label: "OpenAI",
      configured: Boolean(process.env.OPENAI_API_KEY),
      text: true,
      image: true,
      video: false,
    },
    gemini: {
      id: "gemini",
      label: "Google Gemini",
      configured: Boolean(process.env.GEMINI_API_KEY),
      text: true,
      image: false,
      video: false,
    },
    anthropic: {
      id: "anthropic",
      label: "Anthropic Claude",
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      text: true,
      image: false,
      video: false,
    },
    deepseek: {
      id: "deepseek",
      label: "DeepSeek",
      configured: Boolean(process.env.DEEPSEEK_API_KEY),
      text: true,
      image: false,
      video: false,
    },
    xai: {
      id: "xai",
      label: "xAI Grok",
      configured: Boolean(process.env.XAI_API_KEY),
      text: true,
      image: false,
      video: false,
    },
    ollama: {
      id: "ollama",
      label: "Ollama (Local)",
      configured: Boolean(process.env.OLLAMA_BASE_URL),
      text: true,
      image: false,
      video: false,
    },
  };
}

export async function generateAdCopy(params: {
  provider: ProviderId;
  productName: string;
  businessType: string;
  description: string;
  priceCents: number;
  currency: string;
  platform: string;
  style: string;
  language: "en-ZA" | "af-ZA";
}): Promise<string> {
  const reg = getProviderRegistry()[params.provider];
  if (!reg || !reg.configured) {
    throw new Error(`Provider ${params.provider} is not configured on the server`);
  }

  const priceFormatted = `${params.currency} ${(params.priceCents / 100).toFixed(2)}`;
  const prompt = [
    `Create a ${params.platform} ad in ${params.language} using a ${params.style} style.`,
    `Business: ${params.businessType}. Product: ${params.productName} (${priceFormatted}).`,
    `Details: ${params.description}`,
  ].join(" ");

  if (params.provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_TEXT_MODEL || "gpt-4o-mini",
        input: prompt,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI error: ${res.status}`);
    const data = await res.json();
    return data.output_text || JSON.stringify(data);
  }

  if (params.provider === "ollama") {
    const base = process.env.OLLAMA_BASE_URL!.replace(/\/$/, "");
    const res = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OLLAMA_TEXT_MODEL || "llama3.2",
        prompt,
        stream: false,
      }),
    });
    if (!res.ok) throw new Error(`Ollama error: ${res.status}`);
    const data = await res.json();
    return String(data.response ?? "");
  }

  throw new Error(
    `HTTP adapter for ${params.provider} is not yet wired in Phase 1; configure OpenAI or Ollama`
  );
}
