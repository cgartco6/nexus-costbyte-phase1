export type ProviderCapabilityEntry = {
  id: "openai" | "ollama" | "gemini" | "anthropic" | "deepseek" | "xai";
  label: string;
  configured: boolean;
  text: boolean;
  image: boolean;
  video: boolean;
};

export function getProviderRegistry(): Record<string, ProviderCapabilityEntry> {
  return {
    openai: {
      id: "openai",
      label: "OpenAI",
      configured: Boolean(process.env.OPENAI_API_KEY),
      text: true,
      image: true,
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
    gemini: {
      id: "gemini",
      label: "Google Gemini",
      configured: Boolean(process.env.GEMINI_API_KEY),
      text: true,
      image: true,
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
  };
}
