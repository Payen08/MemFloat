import { AppSettings, AppState, MaterialDocument, StudyTask } from '../types';
import { generateId } from '../services/contentParser';

export const DEFAULT_SETTINGS: AppSettings = {
  uiStyle: 'heroui',
  fontSize: 16,
  lyricFontSize: 15,
  opacity: 0.92,
  bgPreset: 'dark',
  theme: 'dark',
  alwaysOnTop: true,
  autoPlayInterval: 8,
  lyricUnitMode: 'sentence',
  showInlineTyping: true,
  typingMaskStyle: 'chars',

  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  offlineMode: false,
  pace: 'standard',
  hintLevel: 'progressive',
  evaluationStandard: 'semantic',

  autoLaunch: false,
  restoreLastSession: true,
  shortcuts: {
    toggleWindow: 'CommandOrControl+Shift+M',
    nextItem: 'CommandOrControl+Shift+Right',
    prevItem: 'CommandOrControl+Shift+Left',
    toggleAnswer: 'CommandOrControl+Shift+Space',
  },

  ttsProvider: 'neural',
  ttsNeuralVoice: 'zh-CN-XiaoxiaoNeural',
  ttsVoice: '',
  ttsRate: 1,
  ttsLoop: false,
  ttsAutoNext: false,
  ttsRecallPauseSeconds: 0,
  ttsApiUrl: 'https://api.openai.com/v1/audio/speech',
  ttsApiKey: '',
  ttsModel: 'tts-1',
  ttsApiVoice: 'nova',

  studyPlanUrl: 'https://payen08.github.io/study-plan/',
  studyPlanSyncId: 'payen',
  studyPlanSupabaseUrl: 'https://atpywxgykzhgtzhdpqbe.supabase.co',
  studyPlanSupabaseKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF0cHl3eGd5a3poZ3R6aGRwcWJlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ3NTAxNzYsImV4cCI6MjA4MDMyNjE3Nn0.UCd3qH2xpR7BpDFkCHUBkEgHXkj3uG1hUW-qMZ7Ys7s',
};

export function createDemoDocuments(): MaterialDocument[] {
  const now = Date.now();
  const doc1: MaterialDocument = {
    id: 'doc_demo_1',
    title: '高效记忆与艾宾浩斯复习法',
    category: '学习方法',
    sourceType: 'md',
    rawContent:
      '# 主动回忆原则\n单纯重复阅读会产生熟悉感错觉，真正强化神经连接的是主动提取信息。每次合上书本尝试复述，哪怕卡壳，记忆留存率也远高于被动浏览。\n\n# 间隔重复机制\n遗忘在学习后的前24小时最为剧烈。在即将遗忘的临界点进行短时复习，可以用最少的时间把短期记忆转化为长期记忆。\n\n# 组块化与联想\n工作记忆容量有限，将零散知识点按逻辑框架拆分为小单元，并提取关键词与口诀，能显著降低背诵阻力。',
    units: [
      {
        id: 'unit_demo_1_1',
        heading: '主动回忆原则',
        text: '单纯重复阅读会产生熟悉感错觉，真正强化神经连接的是主动提取信息。每次合上书本尝试复述，哪怕卡壳，记忆留存率也远高于被动浏览。',
        sentences: [
          '单纯重复阅读会产生熟悉感错觉，真正强化神经连接的是主动提取信息。',
          '每次合上书本尝试复述，哪怕卡壳，记忆留存率也远高于被动浏览。',
        ],
        keywords: ['熟悉感错觉', '神经连接', '主动提取', '尝试复述', '记忆留存率'],
        outline: '1. 重复阅读 = 熟悉感错觉\n2. 核心机制 = 主动提取信息\n3. 实践动作 = 合书复述 > 被动浏览',
        mnemonic: '反被动、重提取：读十遍不如背一遍。',
        explanation: '看懂不等于记住，只有逼大脑把信息“掏出来”，记忆回路才会变粗。',
        mastery: 'unfamiliar',
        errorCount: 1,
        reviewCount: 2,
        lastReviewedAt: now - 3600 * 1000 * 5,
        nextReviewAt: now - 60 * 1000,
      },
      {
        id: 'unit_demo_1_2',
        heading: '间隔重复机制',
        text: '遗忘在学习后的前24小时最为剧烈。在即将遗忘的临界点进行短时复习，可以用最少的时间把短期记忆转化为长期记忆。',
        sentences: [
          '遗忘在学习后的前24小时最为剧烈。',
          '在即将遗忘的临界点进行短时复习，可以用最少的时间把短期记忆转化为长期记忆。',
        ],
        keywords: ['前24小时', '临界点', '短时复习', '短期记忆', '长期记忆'],
        outline: '1. 遗忘规律：前24小时最剧烈\n2. 最佳时机：即将遗忘的临界点\n3. 目标：短时复习转化长期记忆',
        mnemonic: '24小时防陡降，临界点上轻轻推。',
        explanation: '不必一次性死磕两小时，在快忘的时候花两分钟看一眼效果最好。',
        mastery: 'unlearned',
        errorCount: 0,
        reviewCount: 0,
      },
      {
        id: 'unit_demo_1_3',
        heading: '组块化与联想',
        text: '工作记忆容量有限，将零散知识点按逻辑框架拆分为小单元，并提取关键词与口诀，能显著降低背诵阻力。',
        sentences: [
          '工作记忆容量有限，将零散知识点按逻辑框架拆分为小单元，并提取关键词与口诀，能显著降低背诵阻力。',
        ],
        keywords: ['工作记忆', '逻辑框架', '小单元', '关键词', '口诀'],
        outline: '1. 瓶颈：工作记忆容量有限\n2. 方法：按逻辑拆分为小单元 + 关键词/口诀\n3. 效果：降低背诵阻力',
        mnemonic: '拆小块、抓词眼、编口诀。',
        explanation: '人脑一次只能抓 4 个左右的信息块，把长文打包成几个关键词就轻松多了。',
        mastery: 'mastered',
        errorCount: 0,
        reviewCount: 3,
        lastReviewedAt: now - 3600 * 1000 * 24,
        nextReviewAt: now + 3600 * 1000 * 48,
      },
    ],
    createdAt: now - 86400 * 1000 * 2,
    updatedAt: now,
  };

  const doc2: MaterialDocument = {
    id: 'doc_demo_2',
    title: '《岳阳楼记》经典名段',
    category: '古文诗词',
    sourceType: 'text',
    rawContent:
      '# 迁客骚人之情\n若夫淫雨霏霏，连月不开，阴风怒号，浊浪排空；日星隐曜，山岳潜形；商旅不行，樯倾楫摧；薄暮冥冥，虎啸猿啼。\n\n# 古仁人之心\n不以物喜，不以己悲，居庙堂之高则忧其民，处江湖之远则忧其君。先天下之忧而忧，后天下之乐而乐。',
    units: [
      {
        id: 'unit_demo_2_1',
        heading: '迁客骚人之情（阴雨景）',
        text: '若夫淫雨霏霏，连月不开，阴风怒号，浊浪排空；日星隐曜，山岳潜形；商旅不行，樯倾楫摧；薄暮冥冥，虎啸猿啼。',
        sentences: [
          '若夫淫雨霏霏，连月不开，阴风怒号，浊浪排空；',
          '日星隐曜，山岳潜形；',
          '商旅不行，樯倾楫摧；',
          '薄暮冥冥，虎啸猿啼。',
        ],
        keywords: ['淫雨霏霏', '浊浪排空', '日星隐曜', '樯倾楫摧', '虎啸猿啼'],
        outline: '1. 天气与风浪：淫雨、阴风、浊浪\n2. 天地遮蔽：日星隐、山岳潜\n3. 人事受阻：商旅不行、樯倾楫摧\n4. 傍晚氛围：薄暮冥冥、虎啸猿啼',
        mnemonic: '雨风浪 → 日山藏 → 商船毁 → 暮虎猿。',
        explanation: '由天到地、由景到人、由昼到暮，层层递进渲染凄凉悲苦的气氛。',
        mastery: 'unlearned',
        errorCount: 2,
        reviewCount: 1,
      },
      {
        id: 'unit_demo_2_2',
        heading: '古仁人之心（主旨段）',
        text: '不以物喜，不以己悲，居庙堂之高则忧其民，处江湖之远则忧其君。先天下之忧而忧，后天下之乐而乐。',
        sentences: [
          '不以物喜，不以己悲，居庙堂之高则忧其民，处江湖之远则忧其君。',
          '先天下之忧而忧，后天下之乐而乐。',
        ],
        keywords: ['不以物喜', '不以己悲', '庙堂之高', '江湖之远', '先天下之忧而忧'],
        outline: '1. 心境超然：不以物喜，不以己悲\n2. 无论进退：居庙堂忧民，处江湖忧君\n3. 千古名句：先忧后乐',
        mnemonic: '物喜己悲都不动，庙堂忧民江湖君，先忧后乐记心中。',
        explanation: '范仲淹以古仁人自勉，超越个人得失，将天下百姓的苦乐放在首位。',
        mastery: 'unfamiliar',
        errorCount: 0,
        reviewCount: 2,
      },
    ],
    createdAt: now - 86400 * 1000,
    updatedAt: now,
  };

  return [doc1, doc2];
}

export function createInitialAppState(): AppState {
  const docs = createDemoDocuments();
  const defaultTask: StudyTask = {
    id: generateId('task'),
    name: '今日核心记忆计划',
    documentId: docs[0].id,
    unitIds: docs[0].units.map((u) => u.id),
    status: 'active',
    dailyGoalCount: 10,
    dailyGoalMinutes: 15,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return {
    documents: docs,
    tasks: [defaultTask],
    records: [],
    settings: { ...DEFAULT_SETTINGS },
    activeDocumentId: docs[0].id,
    activeTaskId: null,
    activeUnitIndex: 0,
    activeSentenceIndex: 0,
    activeMode: 'original',
    activeScope: 'paragraph',
    customUnitRange: null,
    categories: ['默认分类', '学习方法', '古文诗词', '考研/考公', '英语表达'],
  };
}
