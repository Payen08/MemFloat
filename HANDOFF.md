# MemFloat 桌面记忆工具 V1.0 — 交接文档（HANDOFF）

> 本文档面向完全没有前置上下文的新会话，完整记录项目目标、技术栈、已完成功能、架构文件、已知问题、后续计划以及本轮开发踩过的所有关键坑。

---

## 1. 任务目标与产品定位

- **工作目录**：`/Users/mac/Downloads/原型APP/桌面记忆工具`
- **产品名称**：MemFloat 桌面记忆工具 V1.0
- **核心定位**：一款轻量级、低干扰、支持 AI 辅助与语音朗读的桌面悬浮记忆工具，面向日常电脑办公/学习场景（如考研政治、名词解释、古文诗词、专业课背诵），即开即背、纯本地存储、无需注册登录。
- **技术栈**：`Electron 33` + `React 18` + `TypeScript` + `Vite 6` + 原生 CSS 变量体系（零 Tailwind/PostCSS 依赖）。
- **用户的明确视觉与交互偏好（非常重要，后续改动务必遵守）**：
  1. **零描边美学**：用户反感任何 1px 硬边框/描边（`border: none`），层次靠背景色差（`--surface-solid` / `--card-solid` / `--field-bg`）和柔和投影区分。
  2. **双风格切换 + 明暗模式**：支持 **HeroUI**（大圆角胶囊、柔光主色）与 **SwiftUI / SwiftUIX**（macOS HIG、Apple 系统蓝 `#007AFF`/`#0A84FF`、分段控件、原生滑动开关）切换，支持白天/暗黑一键切换。
  3. **极简低干扰顶栏**：**不要**把所有按钮平铺出来，也**不要**恢复二级 Tab 栏。当前结构为「单顶栏（资料下拉 + 模式胶囊 + 朗读/歌词/置顶/更多菜单/最小化/隐藏）+ 2.5px 极细进度条 + 正文与复述区 + 单行底栏」。
  4. **独立透明底框 & 桌面歌词模式**：支持 0%–100% 透明底框（文字始终 100% 清晰），以及类似桌面歌词的无底框纯文字悬浮模式（只显示一句或一段话，悬停浮现控制胶囊）。

---

## 2. 已完成内容与代码地图

### 2.1 启动与打包命令
```bash
cd "/Users/mac/Downloads/原型APP/桌面记忆工具"
npm install
npm run dev      # 编译 electron/*.ts + 启动 Vite(5173) + 拉起 Electron 悬浮窗
npm run build    # 构建渲染进程 dist/ 与主进程 dist-electron/
npm run package  # electron-builder 打包 macOS .dmg / Windows .exe
```
> 注意：修改 `electron/` 下任意文件后，需要 `Ctrl+C` 停止并重新执行 `npm run dev` 才会重新编译主进程；修改 `src/` 下文件由 Vite 自动热更新。

### 2.2 核心目录与文件清单

#### Electron 主进程（`electron/` -> `tsconfig.electron.json` 编译至 `dist-electron/`）
- `electron/main.ts`：
  - 无边框透明悬浮窗（`frame: false, transparent: true, hasShadow: true, roundedCorners: true, fullscreenable: false`）
  - macOS 最高置顶层级：`setAlwaysOnTop(true, 'screen-saver', 1)` + `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`
  - macOS 原生毛玻璃 `vibrancy`（`hud` / `under-window`）与动态阴影开关 `window:setHasShadow`
  - 窗口态切换：正常悬浮窗 / 最小化（`window:minimize`）/ 极简悬浮条（`window:setCollapsed`）/ 桌面歌词模式（`window:setLyricMode`）/ 管理中心临时放大（`window:setModalMode`）
  - 全局快捷键注册、系统托盘菜单、开机自启
  - **原文件变更实时监听**：`file:watchPaths` + `fs.watch`（450ms 防抖），文件保存后自动重解析并推送 `file:changed`
- `electron/preload.ts`：通过 `contextBridge` 暴露 `window.electronAPI`
- `electron/storage.ts`：原子持久化至 `~/Library/Application Support/memfloat-desktop/memfloat-data/`（`window-state.json` 与 `app-data.json`）
- `electron/fileParser.ts`：解析 `PDF`（`pdf-parse`）、`Word`（`mammoth`）、`TXT`、`Markdown`
- `electron/ttsEngine.ts`：微软神经网络超拟真语音（`msedge-tts@^2.0.4`），网络不可用时在 macOS 自动降级到原生 `/usr/bin/say -v Tingting`

#### 前端核心服务（`src/services/`）
- `src/services/contentParser.ts`：
  - 智能中英文分句、大/小标题自动识别归并（识别 `二、名词解释` + `1、洛可可`、`1. xxx`、`（1）xxx`、短加粗行，避免小标题被拆成独立必背条目）
  - `mergeUpdatedDocument`：原文件同步时按正文/标题匹配原有段落，保留掌握程度、错题次数与 AI 缓存
- `src/services/diffEngine.ts`：
  - 字符级 LCS 对比，自动忽略标点与 Markdown 符号（`*` / `` ` ``）
  - **顿号并列项顺序宽容**（`alignParallelLists`）：自动拆离前导动词（如 `联系具有**客观性、普遍性...**`），并列项换顺序不误判漏/多
  - **语序调换去重计分**：不再把换位置的字按「漏+多」双倍重罚
- `src/services/ttsService.ts`：
  - 三引擎朗读：默认 **微软神经网络语音**（晓晓/云希/云扬/晓伊/云健/Aria）→ **系统本地语音**（已屏蔽 macOS Eloquence 机械音）→ **VoiceStudio / OpenAI `/v1/audio/speech` 自定义接口**
- `src/services/aiService.ts`：
  - 兼容 OpenAI / DeepSeek / 通义千问 / Ollama，无 API Key 时自动离线兜底
  - 支持 AI 带背（理解/提问/4 级分级提示/严格原文与核心观点双标准评估）、AI 内容整理、正文内嵌入式「记忆提示 / 知识点扩展」
- `src/services/spacedRepetition.ts`：艾宾浩斯间隔复习与专项复习队列排序

#### 前端界面组件（`src/components/` & `src/App.tsx`）
- `src/App.tsx`：主应用状态管理、每份文档独立书签记忆（`lastUnitIndex` / `lastSentenceIndex`）、左上角自定义资料下拉（支持 1 键删除资料）、8 模式双列卡片菜单、单句/段循环朗读（`ttsLoop`）、`Cmd+V` 直接粘贴导入、`Cmd + =/-` 缩放字号、大文档搜索+重点星标(`★`)筛选队列弹窗（固定 `380x310px`）
- `src/components/ReciteStage.tsx`：
  - 7 种背诵模式（原文/逐句/整段/关键词/提纲/默背/打字）+ 正文下方内置**可选一体式随手复述框**
  - 点击复述框即进入显式默写态（`isReciting`），切换其他软件也不泄露原文；支持两种实时映射：**`映射: 字`**（填字）与 **`映射: ＊`**（绿色点亮，卡拉 OK 进度感，打字期间不剧透对错，点核对才出准确率）
  - 嵌入式 AI 伴学条（`记忆提示`、`知识点扩展`）
  - 每句独立的 `上次 XX%` 记录 + **本段逐句汇总卡片**（核对完最后一句或全部句子时弹出，展示各句得分/未默状态，一键补背、整段串背、标记已掌握、下一段）
- `src/components/AiTutorView.tsx`：3 阶段渐进式 AI 智能带背
- `src/components/LyricOverlay.tsx`：无底框桌面歌词模式（独立 `lyricFontSize`，悬停淡入控制胶囊，支持逐句/整段切换、朗读、字号、深浅字色）
- `src/components/CollapsedBar.tsx`：极简悬浮收起条
- `src/components/DisplayPopover.tsx`：精简版外观设置（HeroUI/SwiftUI、白天/暗黑、0%–100% 透明度、正文字号、轮播间隔）
- `src/components/QuickImportModal.tsx`：快速导入文本/文件弹窗
- `src/components/ManagerCenter.tsx`：内容管理中心（资料库含手动刷新同步、内容编辑与 AI 整理、背诵任务含编辑与进度条、专项复习、学习进度与记录）
- `src/components/SettingsModal.tsx`：系统设置（AI 模型配置与测试、带背偏好、语音朗读与试听、开机自启与快捷键、JSON 备份导出/恢复）
- `src/styles/global.css`：统一字阶（`--fs-xs: 12px` / `--fs-sm: 13px` / `--fs-title: 14px`）、HeroUI 与 SwiftUI 双主题、零描边控件与原生滑动开关

---

## 3. 当前问题与注意事项

1. **老文档重新解析**：之前用旧解析规则导入的大文档（如《广工337》《肖八》）仍保留旧的分段结果；需在「资料库」点一下刷新同步图标（已关联路径的文档）或重新导入一次，才能套用新的小标题自动归并规则。
2. **自定义范围 (`custom`) 入口被精简**：此前按用户要求移除了搜索弹窗底部多余的「背诵范围：整句/整段/整篇/自定义」按钮排，目前切换「整句/整段」主要通过模式菜单（原文/逐句/整段），如需在某处重新开放「整篇 / 自定义范围」快捷切换，可放到 `···` 菜单中。
3. **本会话环境提示**：此前会话内 `run_command` 曾报错 `failed to build host shell injection`，因此 TypeScript 编译和运行均由用户在本地终端执行验证；新会话如能正常运行终端命令，建议优先跑一次 `npm run build` 做全量类型检查。
4. **遗留未用状态**：`src/App.tsx` 中仍保留 `customUnitRange` 字段以兼容 `ReciteStage` 和旧存档；`ManagerCenter` 和 `SettingsModal` 的部分局部细节未像主悬浮窗那样经过多轮真机截图精调，用户后续可能会继续微调这些二级页面。

---

## 4. 下一步计划（建议优先级）

1. **全量编译体检**：在新会话运行 `npx tsc --noEmit && npm run build`，确认主进程与渲染进程零类型报错、零未用变量警告。
2. **大文档按章节树形浏览**：对于 400+ 段的大资料（如专业课冲刺卷），可在搜索弹窗增加「按大标题折叠/跳转章节」或「一键批量勾选本章重点」。
3. **复述框与逐句汇总细节打磨**：
   - 支持「整段串背」后在汇总卡片直接对比逐句与整段的掌握变化；
   - 支持在主窗口内用 `Cmd/Ctrl + ← / →` 直接切上一条/下一条（不依赖全局快捷键，避免和输入法冲突）。
4. **二级页面视觉复检**：核查「内容管理中心（资料库 / 编辑器 / 专项复习 / 统计）」与「AI 带背」在白天/暗黑、HeroUI/SwiftUI 下的对比度与间距一致性。
5. **打包与图标**：如需正式分发 macOS `.dmg`，需补充 `build/icon.icns` 应用图标并测试 `npm run package`。

---

## 5. 踩过的坑与避坑指南（必看）

1. **macOS Electron 透明窗口 + CSS `backdrop-filter` 会花屏/残影**
   - **现象**：开启 `transparent: true` 后在根容器写 `backdrop-filter: blur(...)`，macOS 下透明底框显示错乱。
   - **正解**：绝不在 `.app-root` 上用 CSS `backdrop-filter`；需要毛玻璃时用 Electron 原生 `mainWindow.setVibrancy('hud' | 'under-window')`，纯透明时关掉 vibrancy。
2. **用外层 `padding` 画 CSS 窗口投影会导致窗口无法拖边缩放**
   - **现象**：`.window-stage` 加了 `22px` padding 画 CSS 阴影后，鼠标放卡片边缘抓不到窗口缩放边，且阴影易被画布硬裁切。
   - **正解**：`padding: 0`，直接使用 macOS 原生 `hasShadow: true` + `roundedCorners: true`，进入桌面歌词模式或 `opacity <= 0.12` 时动态调用 `setHasShadow(false)`。
3. **macOS 置顶层级 `'floating'` 会被全屏应用和切桌面盖住**
   - **正解**：必须用 `win.setAlwaysOnTop(true, 'screen-saver', 1)` + `win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` + `fullscreenable: false`。
4. **React Hooks 顺序导致切换歌词模式闪退**
   - **现象**：在 `if (isLyricMode) return ...` 之后声明 `useCallback`，点击歌词模式直接白屏崩溃。
   - **正解**：所有 `useState / useEffect / useMemo / useCallback` 必须严格写在任何条件 `return` 之前。
5. **浅色模式下白底叠白底（控件隐形）**
   - **现象**：弹窗/卡片背景与输入框背景都用 `--surface`（白色或同色浅灰），输入框和按钮融进背景看不见。
   - **正解**：严格区分三级底色：`--surface-solid`（底布）→ `--card-solid`（纯白卡片/弹窗）→ `--field-bg` / `--field-bg-hover`（输入框、芯片、次级按钮）。
6. **Flexbox 下多条列表把搜索框压扁**
   - **正解**：弹窗内固定头部（如 `.jump-search-box`）必须加 `flex-shrink: 0; min-height: 40px;`，并且弹窗本身定高（`height: 310px`），避免输入拼音过滤为 0 条时弹窗忽大忽小。
7. **复述框聚焦隐藏原文时输入框上下乱跳**
   - **现象**：① 中文替换成半角 `*` 导致 3 行缩成 1 行；② 隐藏 AI 提示条时 `return null` 抽走高度。
   - **正解**：中文用等宽全角 `＊` 遮挡保持行数不变；隐藏 AI 条用 `visibility: hidden; opacity: 0` 保留占位；复述框用 `margin-top: auto` 锚定底部。
8. **默写时切换其他 App 导致 `onBlur` 泄露原文**
   - **正解**：使用显式 `isReciting` 状态（点击复述框开启，失焦不关闭），只有主动点「偷看 / 核对 / 清空」或切换段落才恢复原文。
9. **语音朗读的两个坑**
   - `msedge-tts@1.2.4` 缺少微软新 `Sec-MS-GEC` 校验会报 `Connect Error`，已升级至 `msedge-tts@^2.0.4`。
   - macOS 系统语音里 `Eddy / Flo / Grandma / Reed / Rocko / Sandy / Shelley` 是几乎听不懂的 Eloquence 机械音且排在 `Tingting` 前面，已在 `ttsService.ts` 黑名单屏蔽，并在主进程加了 `/usr/bin/say -v Tingting` 兜底。
10. **逐句模式下状态串句**
    - 之前 `reciteHistory` 和 `mastery` 只按段落存，导致第 1 句的「上次 100%」和「不熟悉」串到第 2 句。现已分别通过 `targetKey: 'sentence:N'` 与 `sentenceMastery: Record<number, MasteryLevel>` 彻底按句隔离。
11. **并列项 Diff 误报漏字**
    - 原文 `联系具有**客观性、普遍性...**` 曾被正则把前导词 `联系具有` 与 `客观性` 粘在一起。现 `alignParallelLists` 会先按 `**` 或相邻词长拆离前导前缀，再对齐并列项顺序。
