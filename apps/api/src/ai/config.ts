export interface AiConfig {
  enabled: boolean;
  key: string;
  model: string;
  url: string;
  secret: string;
  database: string;
  sessionLimit: number;
  ipLimit: number;
  dailyMicros: number;
  monthlyMicros: number;
  inputRate: number;
  outputRate: number;
  maxOutput: number;
  maxConcurrent: number;
  timeoutMs: number;
}
export function aiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const number = (name: string, fallback: number, max: number) => {
    const value = Number(env[name] ?? fallback);
    return Number.isFinite(value) && value >= 0 && value <= max ? value : 0;
  };
  const key = env.AI_API_KEY ?? '';
  const model = env.AI_MODEL ?? '';
  const secret = env.AI_SESSION_SECRET ?? '';
  const inputRate = number('AI_INPUT_USD_PER_1M', 0, 10000);
  const outputRate = number('AI_OUTPUT_USD_PER_1M', 0, 10000);
  const url =
    env.AI_PROVIDER_URL ?? 'https://api.openai.com/v1/chat/completions';
  return {
    enabled:
      env.AI_ENABLED === 'true' &&
      !!key &&
      !!model &&
      secret.length >= 32 &&
      inputRate > 0 &&
      outputRate > 0 &&
      url.startsWith('https://'),
    key,
    model,
    url,
    secret,
    database: env.AI_DATABASE ?? 'data/ai.sqlite',
    inputRate,
    outputRate,
    sessionLimit: Math.floor(number('AI_SESSION_DAILY_LIMIT', 10, 100)),
    ipLimit: Math.floor(number('AI_IP_MINUTE_LIMIT', 30, 100)),
    dailyMicros: Math.floor(number('AI_DAILY_USD', 2, 1000) * 1e6),
    monthlyMicros: Math.floor(number('AI_MONTHLY_USD', 30, 10000) * 1e6),
    maxOutput: Math.floor(number('AI_MAX_OUTPUT_TOKENS', 400, 500)),
    maxConcurrent: Math.floor(number('AI_MAX_CONCURRENT', 2, 4)),
    timeoutMs: Math.floor(number('AI_TIMEOUT_MS', 10000, 15000)),
  };
}
