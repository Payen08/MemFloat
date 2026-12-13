import {
  AiEvaluationResult,
  AppSettings,
  EvaluationStandard,
  MaterialUnit,
} from '../types';
import { computeReciteDiff } from './diffEngine';
import { buildLocalMnemonic, buildLocalOutline, extractLocalKeywords } from './contentParser';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export function isLocalAiEndpoint(apiBaseUrl: string): boolean {
  const raw = apiBaseUrl.trim();
  if (!raw) return false;
  try {
    const normalized = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    const { hostname } = new URL(normalized);
    const host = hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
      return true;
    }
    const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (m172) {
      const second = Number(m172[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function canUseRemoteAi(settings: AppSettings): boolean {
  const baseUrl = settings.apiBaseUrl.trim();
  if (settings.offlineMode || !baseUrl) return false;
  return Boolean(settings.apiKey.trim()) || isLocalAiEndpoint(baseUrl);
}

/**
 * Fetch available models from a local Ollama or OpenAI-compatible server.
 */
export async function fetchLocalAiModels(apiBaseUrl: string): Promise<string[]> {
  const raw = apiBaseUrl.trim();
  if (!raw || !isLocalAiEndpoint(raw)) return [];
  const normalized = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  const seen = new Set<string>();
  const addModel = (name: unknown) => {
    if (typeof name !== 'string') return;
    const trimmed = name.trim();
    if (!trimmed || /^llamacpp:[0-9a-f]{16,}$/i.test(trimmed)) return;
    seen.add(trimmed);
  };

  try {
    const { origin } = new URL(normalized);
    const res = await fetch(`${origin}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
      data.models?.forEach((m) => addModel(m.name || m.model));
    }
  } catch {
    // Fallback to OpenAI /models endpoint
  }

  if (seen.size === 0) {
    try {
      const base = normalized.replace(/\/+$/, '');
      const modelsUrl = base.endsWith('/models') ? base : `${base}/models`;
      const res = await fetch(modelsUrl, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ id?: string }> };
        data.data?.forEach((m) => addModel(m.id));
      }
    } catch {
      // Ignore unreachable local server
    }
  }

  return Array.from(seen);
}

export function isLocalPlaceholderText(text?: string): boolean {
  if (!text) return false;
  return (
    text.startsWith('【本地提示】') ||
    text.startsWith('关键词串联：') ||
    text.startsWith('句首定位词：') ||
    text.includes('AI 暂不可用') ||
    text === '先理解逻辑主干，再逐句复述。'
  );
}

async function callChatCompletion(
  settings: AppSettings,
  messages: ChatMessage[],
  temperature = 0.4
): Promise<string> {
  const baseUrl = settings.apiBaseUrl.replace(/\/+$/, '');
  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const apiKey = settings.apiKey.trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const payload: Record<string, unknown> = {
    model: settings.model || 'gpt-4o-mini',
    messages,
    temperature,
  };
  if (isLocalAiEndpoint(baseUrl)) {
    payload.reasoning_effort = 'none';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`AI 接口返回错误 (${response.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('AI 返回内容为空');
  }
  return content;
}

export async function testAiConnection(settings: AppSettings): Promise<{ ok: boolean; message: string }> {
  const baseUrl = settings.apiBaseUrl.trim();
  if (!baseUrl) {
    return { ok: false, message: '请先填写 API 地址 (Base URL)' };
  }
  if (!settings.apiKey.trim() && !isLocalAiEndpoint(baseUrl)) {
    return { ok: false, message: '请先填写 API Key' };
  }
  try {
    const reply = await callChatCompletion(
      { ...settings, offlineMode: false },
      [
        { role: 'system', content: '你是桌面记忆工具助手，请简短回复“连接成功”。' },
        { role: 'user', content: '测试连接' },
      ],
      0
    );
    return { ok: true, message: `连接成功：${reply.slice(0, 40)}` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '连接失败，请检查地址与 API Key',
    };
  }
}

/**
 * AI 内容整理：提取关键词、提纲、记忆口诀与通俗理解（保留原文）
 */
export async function organizeUnitWithAi(
  unit: MaterialUnit,
  settings: AppSettings
): Promise<{
  keywords: string[];
  outline: string;
  mnemonic: string;
  explanation: string;
  source: 'ai' | 'offline';
}> {
  if (!canUseRemoteAi(settings)) {
    const keywords = extractLocalKeywords(unit.text, 6);
    const outline = buildLocalOutline(unit.heading, unit.sentences);
    const mnemonic = buildLocalMnemonic(unit.sentences, keywords);
    return {
      keywords,
      outline,
      mnemonic,
      explanation: `【离线解析】本段共 ${unit.sentences.length} 句，核心围绕「${keywords.slice(0, 3).join('、') || unit.heading}」展开。建议先记住关键词顺序，再结合提纲逐句串联。`,
      source: 'offline',
    };
  }

  const prompt = `请帮我整理以下背诵材料，严格返回 JSON（不要 Markdown 代码块），字段如下：
{
  "keywords": ["关键词1", "关键词2", ... (4-6个最适合遮挡背诵的核心词)],
  "outline": "逻辑提纲（3-4行，每行简明扼要）",
  "mnemonic": "记忆口诀或联想记忆法（1-2句，朗朗上口）",
  "explanation": "通俗易懂的知识点解释，帮助理解后再记忆（80字以内）"
}

标题：${unit.heading}
原文：
${unit.text}`;

  try {
    const raw = await callChatCompletion(settings, [
      { role: 'system', content: '你是专业的记忆与背诵导师，只输出合法 JSON。' },
      { role: 'user', content: prompt },
    ]);
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as {
      keywords?: string[];
      outline?: string;
      mnemonic?: string;
      explanation?: string;
    };
    return {
      keywords: Array.isArray(parsed.keywords) && parsed.keywords.length > 0
        ? parsed.keywords.slice(0, 8)
        : extractLocalKeywords(unit.text),
      outline: parsed.outline || buildLocalOutline(unit.heading, unit.sentences),
      mnemonic: parsed.mnemonic || buildLocalMnemonic(unit.sentences, unit.keywords),
      explanation: parsed.explanation || '已为你提炼逻辑框架，请先理解再复述。',
      source: 'ai',
    };
  } catch {
    return {
      keywords: extractLocalKeywords(unit.text, 6),
      outline: buildLocalOutline(unit.heading, unit.sentences),
      mnemonic: buildLocalMnemonic(unit.sentences, unit.keywords),
      explanation: 'AI 请求失败，已自动切换为本地智能整理。',
      source: 'offline',
    };
  }
}

/**
 * 嵌入式 AI 伴学：按需生成「关键词关联」「知识点扩展」「记忆口诀」
 */
export async function generateInlineAiInsight(
  unit: MaterialUnit,
  kind: 'keywords' | 'expand' | 'mnemonic',
  settings: AppSettings
): Promise<{ text: string; keywords?: string[]; source: 'ai' | 'offline' }> {
  const cleanText = unit.text.replace(/^\s*[-*•]\s+/gm, '').replace(/[*`]/g, '').trim();

  if (!canUseRemoteAi(settings)) {
    const kws = unit.keywords.length > 0 ? unit.keywords : extractLocalKeywords(cleanText, 5);
    if (kind === 'keywords') {
      return {
        text: `核心词逻辑链：${kws.join('  →  ')}\n（配置 AI 模型后可自动剖析词间因果/递进/转折逻辑关系）`,
        keywords: kws,
        source: 'offline',
      };
    }
    if (kind === 'expand') {
      return {
        text:
          unit.explanation ||
          `【本地提示】本段围绕「${unit.heading.replace(/`/g, '')}」展开，核心概念为：${kws.slice(0, 4).join('、')}。在「系统设置」配置 AI 模型后，可一键生成通俗案例、易混辨析与考法扩展。`,
        source: 'offline',
      };
    }
    return {
      text:
        unit.mnemonic && !isLocalPlaceholderText(unit.mnemonic)
          ? unit.mnemonic
          : buildLocalMnemonic(unit.sentences, kws),
      source: 'offline',
    };
  }

  const promptMap: Record<'keywords' | 'expand' | 'mnemonic', string> = {
    keywords: `请分析以下背诵内容的关键词逻辑关联，用简洁清晰的方式输出（80字以内）：
1. 提炼 3-5 个真正核心的关键词（不要截断词语）
2. 用「词A → 词B → 词C」串联它们之间的因果/递进/方法论关系。

标题：${unit.heading}
原文：${cleanText}`,
    expand: `请对以下知识点做「知识点扩展」，帮助用户深度理解与记忆（120字以内，分点简明）：
- 通俗白话解释或生活例子
- 容易混淆的考点/辨析提示

标题：${unit.heading}
原文：${cleanText}`,
    mnemonic: `请为以下背诵内容写 1 条真正好记的记忆提示（60字以内，直接输出内容本身）：
- 如果是英文句子/作文模板，请拆解出「中文意群骨架 + 核心搭配词」，绝不要把英文单词截断成无意义字母。
- 如果是中文知识点，请给出朗朗上口的口诀或逻辑锚点。

标题：${unit.heading}
原文：${cleanText}`,
  };

  try {
    const reply = await callChatCompletion(
      settings,
      [
        {
          role: 'system',
          content: '你是高效学习与记忆专家，回答极简、精准、直击重点，不使用多余寒暄或 Markdown 标题。',
        },
        { role: 'user', content: promptMap[kind] },
      ],
      0.4
    );
    return { text: reply, source: 'ai' };
  } catch {
    const kws = extractLocalKeywords(cleanText, 5);
    return {
      text:
        kind === 'keywords'
          ? `核心词串联：${kws.join(' → ')}（AI 暂不可用，已使用本地提炼）`
          : kind === 'expand'
          ? `围绕「${unit.heading.replace(/`/g, '')}」的核心概念：${kws.join('、')}。`
          : unit.mnemonic && !isLocalPlaceholderText(unit.mnemonic)
          ? unit.mnemonic
          : buildLocalMnemonic(unit.sentences, kws),
      source: 'offline',
    };
  }
}

/**
 * 主动提问：根据背诵阶段生成引导问题
 */
export async function generateTutorQuestion(
  unit: MaterialUnit,
  stage: 'understand' | 'guided' | 'recall',
  settings: AppSettings
): Promise<string> {
  if (!canUseRemoteAi(settings)) {
    if (stage === 'understand') {
      return `我们先理解「${unit.heading}」的核心意思：这段内容主要讲了哪几个关键点？（关键词参考：${unit.keywords.slice(0, 3).join(' / ') || '见正文'}）`;
    }
    if (stage === 'guided') {
      const firstSentence = unit.sentences[0] || unit.text.slice(0, 18);
      return `现在进入引导回忆：开头是「${firstSentence.slice(0, 12)}…」，请试着顺着逻辑往下打字复述整段内容。`;
    }
    return `独立默背挑战！不看原文，请完整复述「${unit.heading}」（当前评估标准：${settings.evaluationStandard === 'strict' ? '严格原文' : '核心观点正确'}）。`;
  }

  const paceMap = {
    gentle: '温和鼓励、循序渐进',
    standard: '清晰高效、重点突出',
    intensive: '高强度快节奏、直击易错点',
  };

  try {
    return await callChatCompletion(
      settings,
      [
        {
          role: 'system',
          content: `你是桌面背诵导师，风格${paceMap[settings.pace]}。用简洁的一两句话主动提问引导用户回忆，不要直接泄露完整原文。`,
        },
        {
          role: 'user',
          content: `阶段：${stage}。标题：${unit.heading}。原文：${unit.text}。请给出一个引导性提问。`,
        },
      ],
      0.5
    );
  } catch {
    return `请尝试用自己的记忆复述「${unit.heading}」的核心内容，卡壳时可以点击下方分级提示。`;
  }
}

/**
 * 分级提示（1: 关键词 -> 2: 首句 -> 3: 提纲 -> 4: 完整原文）
 */
export function getProgressiveHint(unit: MaterialUnit, level: 1 | 2 | 3 | 4): {
  label: string;
  content: string;
} {
  if (level === 1) {
    const kws = unit.keywords.length > 0 ? unit.keywords : extractLocalKeywords(unit.text);
    return {
      label: '一级提示 · 关键词',
      content: kws.join('  /  ') || '暂无关键词',
    };
  }
  if (level === 2) {
    const first = unit.sentences[0] || unit.text.slice(0, 24);
    return {
      label: '二级提示 · 首句引导',
      content: first,
    };
  }
  if (level === 3) {
    return {
      label: '三级提示 · 提纲与口诀',
      content: `${unit.outline}\n\n💡 ${unit.mnemonic || '按顺序串联核心关键词'}`,
    };
  }
  return {
    label: '四级提示 · 完整原文',
    content: unit.text,
  };
}

/**
 * 复述评估：支持「严格原文背诵」与「核心观点正确」双标准
 */
export async function evaluateRecitation(
  unit: MaterialUnit,
  userInput: string,
  standard: EvaluationStandard,
  settings: AppSettings
): Promise<AiEvaluationResult> {
  const diff = computeReciteDiff(unit.text, userInput, true);
  const kws = unit.keywords.length > 0 ? unit.keywords : extractLocalKeywords(unit.text);
  const hitKws = kws.filter((kw) => userInput.includes(kw));
  const missedKws = kws.filter((kw) => !userInput.includes(kw));

  if (!canUseRemoteAi(settings)) {
    const kwRatio = kws.length > 0 ? Math.round((hitKws.length / kws.length) * 100) : diff.accuracy;
    const score = standard === 'strict' ? diff.accuracy : Math.round(diff.accuracy * 0.4 + kwRatio * 0.6);
    const passed = standard === 'strict' ? score >= 85 : score >= 70;

    return {
      score,
      passed,
      standard,
      keyPointsHit: hitKws,
      missingPoints: missedKws.length > 0 ? missedKws.map((k) => `遗漏关键词「${k}」`) : [],
      wrongPoints: diff.wrongCount > 0 ? [`有 ${diff.wrongCount} 处字词偏差，${diff.missingCount} 字遗漏`] : [],
      feedback: passed
        ? `很棒！本次复述得分 ${score} 分，已达到「${standard === 'strict' ? '严格原文' : '核心观点正确'}」标准。`
        : `本次得分 ${score} 分，距离掌握还差一点。重点补齐遗漏的关键词，再试一次！`,
      nextSuggestion: passed
        ? '建议标记为「已掌握」，进入下一段或开启独立默背巩固。'
        : '建议先查看二级/三级提示，针对遗漏部分再复述一遍。',
      source: 'offline',
    };
  }

  const standardDesc =
    standard === 'strict'
      ? '严格原文背诵（要求字句高度准确，错字、漏字、多字需明确指出，85分以上为通过）'
      : '核心观点正确（允许换词表述，只要核心逻辑、关键知识点完整且无事实错误，70分以上为通过）';

  const prompt = `请评估用户的背诵复述，严格返回 JSON（不要 Markdown 代码块）：
{
  "score": 0-100的整数,
  "passed": true或false,
  "keyPointsHit": ["命中的核心观点或关键词"],
  "missingPoints": ["遗漏的内容"],
  "wrongPoints": ["错误表述或错漏字"],
  "feedback": "简明扼要的导师点评（60字以内）",
  "nextSuggestion": "下一步巩固建议（30字以内）"
}

评估标准：${standardDesc}
原文：
${unit.text}

用户复述：
${userInput}`;

  try {
    const raw = await callChatCompletion(
      settings,
      [
        { role: 'system', content: '你是专业且严谨的背诵评估导师，只输出合法 JSON。' },
        { role: 'user', content: prompt },
      ],
      0.2
    );
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Partial<AiEvaluationResult>;
    const score = typeof parsed.score === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.score))) : diff.accuracy;
    return {
      score,
      passed: typeof parsed.passed === 'boolean' ? parsed.passed : score >= (standard === 'strict' ? 85 : 70),
      standard,
      keyPointsHit: Array.isArray(parsed.keyPointsHit) ? parsed.keyPointsHit : hitKws,
      missingPoints: Array.isArray(parsed.missingPoints) ? parsed.missingPoints : [],
      wrongPoints: Array.isArray(parsed.wrongPoints) ? parsed.wrongPoints : [],
      feedback: parsed.feedback || `本次复述得分 ${score} 分。`,
      nextSuggestion: parsed.nextSuggestion || '继续强化薄弱句，巩固记忆。',
      source: 'ai',
    };
  } catch {
    return {
      score: diff.accuracy,
      passed: diff.accuracy >= (standard === 'strict' ? 85 : 70),
      standard,
      keyPointsHit: hitKws,
      missingPoints: missedKws.map((k) => `遗漏关键词「${k}」`),
      wrongPoints: diff.wrongCount > 0 ? [`检测到 ${diff.wrongCount} 处字词差异`] : [],
      feedback: `AI 评估暂时不可用，已使用本地精确对比（得分 ${diff.accuracy} 分）。`,
      nextSuggestion: diff.accuracy >= 85 ? '表现不错，可以继续下一节。' : '建议对照原文修正遗漏后再默背一次。',
      source: 'offline',
    };
  }
}
