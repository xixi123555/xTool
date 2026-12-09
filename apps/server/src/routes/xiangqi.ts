/**
 * 中国象棋人机对弈：让大模型从本地引擎给出的候选着法中选一手。
 *
 * 走子合法性完全由前端规则引擎保证，服务端只做「选择题」，
 * 这样模型即使不懂坐标也不会把棋局下成非法局面；调用失败时前端自动用本地引擎兜底。
 */
import express, { Request, Response } from 'express';
import { AppKey } from '../models/AppKey.js';
import { authenticate } from '../middleware/auth.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = express.Router();

const DEFAULT_DEEPSEEK_URL = 'https://api.deepseek.com';
const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
const DEFAULT_CLAUDE_MODEL = 'claude-3-5-sonnet-20241022';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const REQUEST_TIMEOUT_MS = 20_000;
const MOVE_ID_PATTERN = /^\d,\d>\d,\d$/;
const DIFFICULTY_LABELS: Record<string, string> = {
  low: '低',
  medium: '中',
  high: '高',
};
const DIFFICULTY_GUIDES: Record<string, string> = {
  low: '轻松应战，不必追求最优解，但不要主动送子。',
  medium: '稳健应对，优先保证子力安全。',
  high: '全力争胜，选择你认为最强的一手。',
};

interface CandidatePayload {
  id: string;
  notation: string;
  score: number;
}

interface ModelResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

interface ClaudeResponse {
  content?: Array<{ type?: string; text?: string }>;
}

type Provider = 'deepseek' | 'claude';

interface ModelConfig {
  provider: Provider;
  apiKey: string;
  model: string;
}

router.use((req, res, next) => {
  authenticate(req as unknown as AuthenticatedRequest, res, next);
});

/**
 * 模型优先级：用户配置的 DeepSeek 密钥 → 环境变量 DEEPSEEK_API_KEY → 环境变量 ANTHROPIC_API_KEY。
 * 服务端已有 Claude 代理，未配置 DeepSeek 时可以直接复用同一个模型能力。
 */
async function resolveModel(userId: number): Promise<ModelConfig | null> {
  let storedKey = '';
  try {
    const stored = await AppKey.getByUserAndKeyName(userId, 'deepseek');
    storedKey = stored?.app_key?.trim() ?? '';
  } catch (error) {
    // 数据库暂时不可用时仍允许用环境变量兜底
    console.warn('[xiangqi] 读取用户密钥失败，改用环境变量:', error);
  }

  const deepseekKey = storedKey || process.env.DEEPSEEK_API_KEY?.trim() || '';
  if (deepseekKey) {
    return {
      provider: 'deepseek',
      apiKey: deepseekKey,
      model: process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL,
    };
  }

  const claudeKey = process.env.ANTHROPIC_API_KEY?.trim() || '';
  if (claudeKey) {
    return {
      provider: 'claude',
      apiKey: claudeKey,
      model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODEL,
    };
  }

  return null;
}

function providerLabel(provider: Provider): string {
  return provider === 'deepseek' ? 'DeepSeek' : 'Claude';
}

function deepseekBaseUrl(): string {
  return (process.env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_DEEPSEEK_URL).replace(/\/+$/, '');
}

function temperatureFor(difficulty: string): number {
  if (difficulty === 'low') return 0.9;
  if (difficulty === 'high') return 0.2;
  return 0.5;
}

async function callDeepSeek(
  config: ModelConfig,
  prompt: string,
  difficulty: string,
  signal: AbortSignal,
): Promise<string> {
  const upstream = await fetch(`${deepseekBaseUrl()}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      temperature: temperatureFor(difficulty),
      max_tokens: 200,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            '你是中国象棋棋手。你只能从用户给出的候选着法中选择一手，禁止编造候选之外的着法。',
        },
        { role: 'user', content: prompt },
      ],
    }),
    signal,
  });

  if (!upstream.ok) {
    const detail = await upstream.text();
    console.error('[xiangqi] DeepSeek 返回异常:', upstream.status, detail.slice(0, 500));
    throw new Error('upstream');
  }

  const payload = (await upstream.json()) as ModelResponse;
  return payload.choices?.[0]?.message?.content ?? '';
}

async function callClaude(
  config: ModelConfig,
  prompt: string,
  difficulty: string,
  signal: AbortSignal,
): Promise<string> {
  const upstream = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 300,
      temperature: temperatureFor(difficulty),
      system:
        '你是中国象棋棋手。你只能从用户给出的候选着法中选择一手，禁止编造候选之外的着法。只输出 JSON。',
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!upstream.ok) {
    const detail = await upstream.text();
    console.error('[xiangqi] Claude 返回异常:', upstream.status, detail.slice(0, 500));
    throw new Error('upstream');
  }

  const payload = (await upstream.json()) as ClaudeResponse;
  return (
    payload.content
      ?.filter((item) => item.type === 'text')
      .map((item) => item.text ?? '')
      .join('') ?? ''
  );
}

async function requestModelMove(
  config: ModelConfig,
  prompt: string,
  difficulty: string,
  signal: AbortSignal,
): Promise<string> {
  return config.provider === 'deepseek'
    ? callDeepSeek(config, prompt, difficulty, signal)
    : callClaude(config, prompt, difficulty, signal);
}

function parseCandidates(value: unknown): CandidatePayload[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is { id?: unknown; notation?: unknown; score?: unknown } =>
        typeof item === 'object' && item !== null,
    )
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      notation: typeof item.notation === 'string' ? item.notation.slice(0, 16) : '',
      score: typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : 0,
    }))
    .filter((item) => MOVE_ID_PATTERN.test(item.id))
    .slice(0, 20);
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

function extractMove(content: string, candidates: CandidatePayload[]): string | null {
  const ids = candidates.map((candidate) => candidate.id);
  const pick = (value: string): string | null => {
    if (ids.includes(value)) return value;
    // 模型偶尔会回中文棋谱，能对上候选就接受
    return candidates.find((candidate) => candidate.notation === value)?.id ?? null;
  };

  const cleaned = content
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as { move?: unknown; id?: unknown };
    const value = typeof parsed.move === 'string' ? parsed.move : parsed.id;
    if (typeof value === 'string') {
      const matched = pick(value);
      if (matched) return matched;
    }
  } catch {
    // 模型偶尔会在 JSON 前后加说明，继续用正则匹配
  }

  const quoted = /"move"\s*:\s*"([^"]+)"/.exec(content);
  if (quoted?.[1]) {
    const matched = pick(quoted[1]);
    if (matched) return matched;
  }
  return ids.find((id) => content.includes(id)) ?? null;
}

function extractReason(content: string): string | undefined {
  const match = /"reason"\s*:\s*"([^"]{0,80})"/.exec(content);
  return match?.[1]?.trim() || undefined;
}

function buildPrompt(input: {
  fen: string;
  side: string;
  difficulty: string;
  candidates: CandidatePayload[];
  history: string[];
  sorted: boolean;
}): string {
  const sideLabel = input.side === 'red' ? '红方' : '黑方';
  const list = (input.sorted ? input.candidates : shuffle(input.candidates))
    .map((candidate, index) => `${index + 1}. ${candidate.id} ${candidate.notation}`)
    .join('\n');

  return [
    `当前局面 FEN：${input.fen}`,
    `你执${sideLabel}，轮到你了。`,
    `最近着法：${input.history.length > 0 ? input.history.join('，') : '开局'}`,
    `对局难度：${DIFFICULTY_LABELS[input.difficulty] ?? '中'}。${DIFFICULTY_GUIDES[input.difficulty] ?? DIFFICULTY_GUIDES.medium}`,
    input.sorted ? '候选着法（已按推荐程度排序，第一项最稳）：' : '候选着法：',
    list,
    '只能从候选着法中选择一个坐标编号（形如 7,7>4,7），不要编造其他着法。',
    '只返回 JSON，不要输出其他内容：{"move":"候选的坐标编号","reason":"不超过20个字的思路"}',
  ].join('\n');
}

router.get('/status', async (req: Request, res: Response) => {
  const user = (req as AuthenticatedRequest).user;
  const config = await resolveModel(user.id);
  res.json({
    configured: Boolean(config),
    provider: config ? providerLabel(config.provider) : null,
    model: config?.model ?? '',
  });
});

router.post('/move', async (req: Request, res: Response) => {
  const user = (req as AuthenticatedRequest).user;
  const body = req.body as {
    fen?: unknown;
    side?: unknown;
    difficulty?: unknown;
    candidates?: unknown;
    history?: unknown;
  };

  const fen = typeof body.fen === 'string' ? body.fen.replace(/\s+/g, ' ').slice(0, 120) : '';
  const side = body.side === 'black' ? 'black' : 'red';
  const difficulty =
    body.difficulty === 'low' || body.difficulty === 'high' ? body.difficulty : 'medium';
  const candidates = parseCandidates(body.candidates);
  const history = Array.isArray(body.history)
    ? body.history
        .filter((item): item is string => typeof item === 'string')
        .slice(-12)
        .map((item) => item.slice(0, 24))
    : [];

  if (!fen || candidates.length === 0) {
    res.status(400).json({ error: '缺少当前局面或候选着法' });
    return;
  }

  const config = await resolveModel(user.id);
  if (!config) {
    res.status(503).json({
      error: '尚未配置中国象棋的大模型密钥',
      code: 'AI_NOT_CONFIGURED',
    });
    return;
  }

  const prompt = buildPrompt({
    fen,
    side,
    difficulty,
    candidates,
    history,
    sorted: difficulty === 'high',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const content = await requestModelMove(config, prompt, difficulty, controller.signal);

    const move = extractMove(content, candidates);
    if (!move) {
      console.warn('[xiangqi] 大模型没有给出有效着法:', content.slice(0, 300));
      res.status(502).json({ error: '大模型没有给出可用着法' });
      return;
    }

    res.json({
      move,
      model: config.model,
      provider: providerLabel(config.provider),
      reason: extractReason(content),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      res.status(504).json({ error: '大模型思考超时，请稍后重试' });
      return;
    }
    console.error('[xiangqi] 请求大模型失败:', error);
    res.status(502).json({ error: '大模型暂时无法应战，请稍后重试' });
  } finally {
    clearTimeout(timer);
  }
});

export default router;
