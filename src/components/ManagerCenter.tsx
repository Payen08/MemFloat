import React, { useMemo, useState } from 'react';
import {
  X,
  FolderOpen,
  FileText,
  ListChecks,
  Flame,
  BarChart3,
  Plus,
  FileUp,
  Search,
  Copy,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  Scissors,
  Merge,
  Sparkles,
  Play,
  Pause,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  AppSettings,
  MaterialDocument,
  MaterialUnit,
  ReciteMode,
  StudyRecord,
  StudyTask,
} from '../types';
import {
  buildLocalMnemonic,
  buildLocalOutline,
  extractLocalKeywords,
  generateId,
  splitIntoSentences,
} from '../services/contentParser';
import { organizeUnitWithAi } from '../services/aiService';
import { buildAdaptiveReviewQueue } from '../services/spacedRepetition';

interface ManagerCenterProps {
  documents: MaterialDocument[];
  tasks: StudyTask[];
  records: StudyRecord[];
  categories: string[];
  settings: AppSettings;
  activeDocumentId: string;
  onClose: () => void;
  onSelectToRecite: (docId: string, unitIndex?: number, mode?: ReciteMode) => void;
  onImportFiles: () => Promise<void>;
  onOpenQuickImport: () => void;
  onUpdateDocument: (doc: MaterialDocument) => void;
  onSyncDocument: (docId: string) => Promise<void>;
  onDuplicateDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  onAddCategory: (name: string) => void;
  onCreateTask: (task: StudyTask) => void;
  onUpdateTask: (task: StudyTask) => void;
  onDeleteTask: (taskId: string) => void;
  onStartTask: (task: StudyTask) => void;
}

type TabKey = 'library' | 'editor' | 'tasks' | 'review' | 'analytics';

export const ManagerCenter: React.FC<ManagerCenterProps> = ({
  documents,
  tasks,
  records,
  categories,
  settings,
  activeDocumentId,
  onClose,
  onSelectToRecite,
  onImportFiles,
  onOpenQuickImport,
  onUpdateDocument,
  onSyncDocument,
  onDuplicateDocument,
  onDeleteDocument,
  onAddCategory,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onStartTask,
}) => {
  const [tab, setTab] = useState<TabKey>('library');
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingDocId, setEditingDocId] = useState<string>(activeDocumentId || documents[0]?.id || '');
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [organizingUnitId, setOrganizingUnitId] = useState<string | null>(null);

  // Task creation & editing state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskName, setTaskName] = useState('');
  const [taskDocId, setTaskDocId] = useState<string>(documents[0]?.id || '');
  const [taskSelectedUnits, setTaskSelectedUnits] = useState<string[]>([]);
  const [taskDailyCount, setTaskDailyCount] = useState(10);
  const [taskDailyMinutes, setTaskDailyMinutes] = useState(15);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      const catOk = selectedCategory === '全部' || d.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const qOk =
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.rawContent.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [documents, selectedCategory, searchQuery]);

  const editingDoc = useMemo(
    () => documents.find((d) => d.id === editingDocId) || documents[0],
    [documents, editingDocId]
  );

  const reviewQueue = useMemo(() => buildAdaptiveReviewQueue(documents), [documents]);

  const topMissedWords = useMemo(() => {
    const agg = new Map<
      string,
      { word: string; count: number; documentId: string; unitIndex: number; heading: string }
    >();
    for (const doc of documents) {
      doc.units.forEach((u, unitIndex) => {
        if (!u.missedWords) return;
        for (const [word, cnt] of Object.entries(u.missedWords)) {
          if (!word || cnt <= 0) continue;
          const prev = agg.get(word);
          if (!prev) {
            agg.set(word, { word, count: cnt, documentId: doc.id, unitIndex, heading: u.heading });
          } else {
            prev.count += cnt;
          }
        }
      });
    }
    return Array.from(agg.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 14);
  }, [documents]);

  // Analytics metrics
  const analytics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const todayRecords = records.filter((r) => r.date === today);
    const todayCount = todayRecords.reduce((acc, r) => acc + r.reciteCount, 0);
    const todayMinutes = Math.round(
      todayRecords.reduce((acc, r) => acc + r.durationSeconds, 0) / 60
    );

    let totalUnits = 0;
    let mastered = 0;
    let unfamiliar = 0;
    let unlearned = 0;
    for (const d of documents) {
      for (const u of d.units) {
        totalUnits++;
        if (u.mastery === 'mastered') mastered++;
        else if (u.mastery === 'unfamiliar') unfamiliar++;
        else unlearned++;
      }
    }

    const activeTask = tasks.find((t) => t.status === 'active');
    return {
      todayCount,
      todayMinutes,
      goalCount: activeTask?.dailyGoalCount || 10,
      goalMinutes: activeTask?.dailyGoalMinutes || 15,
      totalUnits,
      mastered,
      unfamiliar,
      unlearned,
    };
  }, [documents, records, tasks]);

  // Unit Editor actions
  const updateUnitInEditingDoc = (unitId: string, updater: (u: MaterialUnit) => MaterialUnit) => {
    if (!editingDoc) return;
    const nextUnits = editingDoc.units.map((u) => (u.id === unitId ? updater(u) : u));
    onUpdateDocument({
      ...editingDoc,
      units: nextUnits,
      rawContent: nextUnits.map((u) => `# ${u.heading}\n${u.text}`).join('\n\n'),
      updatedAt: Date.now(),
    });
  };

  const handleAddUnit = () => {
    if (!editingDoc) return;
    const newUnit: MaterialUnit = {
      id: generateId('unit'),
      heading: `新知识点 ${editingDoc.units.length + 1}`,
      text: '在此输入背诵内容...',
      sentences: ['在此输入背诵内容...'],
      keywords: [],
      outline: '',
      mnemonic: '',
      mastery: 'unlearned',
      errorCount: 0,
      reviewCount: 0,
    };
    onUpdateDocument({
      ...editingDoc,
      units: [...editingDoc.units, newUnit],
      updatedAt: Date.now(),
    });
  };

  const handleDeleteUnit = (unitId: string) => {
    if (!editingDoc || editingDoc.units.length <= 1) return;
    const nextUnits = editingDoc.units.filter((u) => u.id !== unitId);
    onUpdateDocument({ ...editingDoc, units: nextUnits, updatedAt: Date.now() });
  };

  const handleMoveUnit = (idx: number, delta: -1 | 1) => {
    if (!editingDoc) return;
    const target = idx + delta;
    if (target < 0 || target >= editingDoc.units.length) return;
    const next = [...editingDoc.units];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onUpdateDocument({ ...editingDoc, units: next, updatedAt: Date.now() });
  };

  const handleSplitUnit = (idx: number) => {
    if (!editingDoc) return;
    const u = editingDoc.units[idx];
    const sents = splitIntoSentences(u.text);
    if (sents.length < 2) return;
    const mid = Math.ceil(sents.length / 2);
    const firstSents = sents.slice(0, mid);
    const secondSents = sents.slice(mid);
    const firstText = firstSents.join('');
    const secondText = secondSents.join('');

    const u1: MaterialUnit = {
      ...u,
      text: firstText,
      sentences: firstSents,
      keywords: extractLocalKeywords(firstText),
      outline: buildLocalOutline(u.heading, firstSents),
      mnemonic: buildLocalMnemonic(firstSents, extractLocalKeywords(firstText)),
    };
    const u2: MaterialUnit = {
      id: generateId('unit'),
      heading: `${u.heading}（续）`,
      text: secondText,
      sentences: secondSents,
      keywords: extractLocalKeywords(secondText),
      outline: buildLocalOutline(`${u.heading}（续）`, secondSents),
      mnemonic: buildLocalMnemonic(secondSents, extractLocalKeywords(secondText)),
      mastery: 'unlearned',
      errorCount: 0,
      reviewCount: 0,
    };

    const next = [...editingDoc.units];
    next.splice(idx, 1, u1, u2);
    onUpdateDocument({ ...editingDoc, units: next, updatedAt: Date.now() });
  };

  const handleMergeWithNext = (idx: number) => {
    if (!editingDoc || idx >= editingDoc.units.length - 1) return;
    const u1 = editingDoc.units[idx];
    const u2 = editingDoc.units[idx + 1];
    const mergedText = `${u1.text}\n${u2.text}`;
    const mergedSents = splitIntoSentences(mergedText);
    const mergedKws = extractLocalKeywords(mergedText);

    const merged: MaterialUnit = {
      ...u1,
      text: mergedText,
      sentences: mergedSents,
      keywords: mergedKws,
      outline: buildLocalOutline(u1.heading, mergedSents),
      mnemonic: buildLocalMnemonic(mergedSents, mergedKws),
    };
    const next = [...editingDoc.units];
    next.splice(idx, 2, merged);
    onUpdateDocument({ ...editingDoc, units: next, updatedAt: Date.now() });
  };

  const handleAiOrganizeUnit = async (unit: MaterialUnit) => {
    setOrganizingUnitId(unit.id);
    try {
      const res = await organizeUnitWithAi(unit, settings);
      updateUnitInEditingDoc(unit.id, (prev) => ({
        ...prev,
        keywords: res.keywords,
        outline: res.outline,
        mnemonic: res.mnemonic,
        explanation: res.explanation,
      }));
    } finally {
      setOrganizingUnitId(null);
    }
  };

  const handleCreateTaskSubmit = () => {
    const doc = documents.find((d) => d.id === taskDocId);
    if (!doc) return;
    const unitIds = taskSelectedUnits.length > 0 ? taskSelectedUnits : doc.units.map((u) => u.id);
    if (editingTaskId) {
      const existing = tasks.find((t) => t.id === editingTaskId);
      if (existing) {
        onUpdateTask({
          ...existing,
          name: taskName.trim() || `${doc.title} 背诵任务`,
          documentId: doc.id,
          unitIds,
          dailyGoalCount: taskDailyCount,
          dailyGoalMinutes: taskDailyMinutes,
          updatedAt: Date.now(),
        });
      }
      setEditingTaskId(null);
    } else {
      const task: StudyTask = {
        id: generateId('task'),
        name: taskName.trim() || `${doc.title} 背诵任务`,
        documentId: doc.id,
        unitIds,
        status: 'active',
        dailyGoalCount: taskDailyCount,
        dailyGoalMinutes: taskDailyMinutes,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      onCreateTask(task);
    }
    setTaskName('');
    setTaskSelectedUnits([]);
  };

  const handleStartEditTask = (task: StudyTask) => {
    setEditingTaskId(task.id);
    setTaskName(task.name);
    setTaskDocId(task.documentId);
    setTaskSelectedUnits(task.unitIds);
    setTaskDailyCount(task.dailyGoalCount);
    setTaskDailyMinutes(task.dailyGoalMinutes);
  };

  const handleCancelEditTask = () => {
    setEditingTaskId(null);
    setTaskName('');
    setTaskSelectedUnits([]);
    setTaskDailyCount(10);
    setTaskDailyMinutes(15);
  };

  const selectedTaskDoc = documents.find((d) => d.id === taskDocId);

  return (
    <div className="manager-overlay no-drag">
      <div className="manager-shell">
        <div className="manager-topbar drag-region">
          <div className="manager-brand">
            <FolderOpen size={17} />
            <span>内容管理中心</span>
          </div>
          <div className="manager-tabs no-drag">
            <button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
              <FileText size={14} /> 资料库
            </button>
            <button className={tab === 'editor' ? 'active' : ''} onClick={() => setTab('editor')}>
              <Edit3 size={14} /> 内容编辑
            </button>
            <button className={tab === 'tasks' ? 'active' : ''} onClick={() => setTab('tasks')}>
              <ListChecks size={14} /> 背诵任务
            </button>
            <button className={tab === 'review' ? 'active' : ''} onClick={() => setTab('review')}>
              <Flame size={14} /> 专项复习 ({reviewQueue.length})
            </button>
            <button className={tab === 'analytics' ? 'active' : ''} onClick={() => setTab('analytics')}>
              <BarChart3 size={14} /> 进度与记录
            </button>
          </div>
          <button className="icon-btn-sm no-drag" onClick={onClose} title="返回悬浮窗">
            <X size={16} />
          </button>
        </div>

        <div className="manager-body">
          {/* TAB 1: 资料库 */}
          {tab === 'library' && (
            <div className="library-layout">
              <aside className="library-sidebar">
                <div className="sidebar-label">资料分类</div>
                <button
                  className={`cat-item ${selectedCategory === '全部' ? 'active' : ''}`}
                  onClick={() => setSelectedCategory('全部')}
                >
                  全部资料 ({documents.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    className={`cat-item ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat} ({documents.filter((d) => d.category === cat).length})
                  </button>
                ))}
                <div className="add-cat-row">
                  <input
                    className="text-input-sm"
                    placeholder="新建分类..."
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newCategoryName.trim()) {
                        onAddCategory(newCategoryName.trim());
                        setNewCategoryName('');
                      }
                    }}
                  />
                  <button
                    className="icon-btn-sm"
                    onClick={() => {
                      if (newCategoryName.trim()) {
                        onAddCategory(newCategoryName.trim());
                        setNewCategoryName('');
                      }
                    }}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </aside>

              <div className="library-main">
                <div className="library-toolbar">
                  <div className="search-box">
                    <Search size={14} />
                    <input
                      placeholder="搜索资料标题或内容..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <button className="btn-ghost-sm" onClick={onImportFiles}>
                    <FileUp size={13} /> 导入文件 (PDF/Word/MD/TXT)
                  </button>
                  <button className="btn-primary-sm" onClick={onOpenQuickImport}>
                    <Plus size={13} /> 新建文本
                  </button>
                </div>

                <div className="doc-grid">
                  {filteredDocs.map((doc) => {
                    const masteredCount = doc.units.filter((u) => u.mastery === 'mastered').length;
                    const progress = Math.round((masteredCount / Math.max(1, doc.units.length)) * 100);
                    return (
                      <div key={doc.id} className="doc-card">
                        <div className="doc-card-head">
                          {renamingDocId === doc.id ? (
                            <input
                              className="text-input-sm"
                              autoFocus
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => {
                                if (renameValue.trim()) {
                                  onUpdateDocument({ ...doc, title: renameValue.trim(), updatedAt: Date.now() });
                                }
                                setRenamingDocId(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (renameValue.trim()) {
                                    onUpdateDocument({ ...doc, title: renameValue.trim(), updatedAt: Date.now() });
                                  }
                                  setRenamingDocId(null);
                                }
                              }}
                            />
                          ) : (
                            <div
                              className="doc-card-title"
                              onClick={() => {
                                onSelectToRecite(doc.id);
                                onClose();
                              }}
                            >
                              {doc.title}
                            </div>
                          )}
                          <span className="doc-type-badge">{doc.sourceType.toUpperCase()}</span>
                        </div>

                        <div className="doc-card-meta">
                          <select
                            className="cat-mini-select"
                            value={doc.category}
                            onChange={(e) =>
                              onUpdateDocument({ ...doc, category: e.target.value, updatedAt: Date.now() })
                            }
                          >
                            {categories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <span>{doc.units.length} 段 · 已掌握 {progress}%</span>
                        </div>

                        <div className="progress-bar-thin">
                          <div className="progress-fill" style={{ width: `${progress}%` }} />
                        </div>

                        <div className="doc-card-actions">
                          <button
                            className="btn-primary-sm"
                            onClick={() => {
                              onSelectToRecite(doc.id);
                              onClose();
                            }}
                          >
                            开始背诵
                          </button>
                          <button
                            className="btn-ghost-sm"
                            onClick={() => {
                              setEditingDocId(doc.id);
                              setTab('editor');
                            }}
                          >
                            编辑/AI整理
                          </button>
                          {doc.sourceFilePath && (
                            <button
                              className="icon-btn-sm"
                              title={`同步原文件：${doc.sourceFilePath}`}
                              onClick={() => onSyncDocument(doc.id)}
                            >
                              <RefreshCw size={13} />
                            </button>
                          )}
                          <button
                            className="icon-btn-sm"
                            title="重命名"
                            onClick={() => {
                              setRenamingDocId(doc.id);
                              setRenameValue(doc.title);
                            }}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            className="icon-btn-sm"
                            title="复制资料"
                            onClick={() => onDuplicateDocument(doc.id)}
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            className="icon-btn-sm danger"
                            title="删除资料"
                            onClick={() => onDeleteDocument(doc.id)}
                            disabled={documents.length <= 1}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 内容编辑与 AI 整理 */}
          {tab === 'editor' && editingDoc && (
            <div className="editor-panel">
              <div className="editor-toolbar">
                <select
                  className="select-input"
                  value={editingDoc.id}
                  onChange={(e) => setEditingDocId(e.target.value)}
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}（{d.units.length} 段）
                    </option>
                  ))}
                </select>
                <button className="btn-primary-sm" onClick={handleAddUnit}>
                  <Plus size={13} /> 新增段落单元
                </button>
              </div>

              <div className="unit-editor-list">
                {editingDoc.units.map((unit, idx) => (
                  <div key={unit.id} className="unit-editor-card">
                    <div className="unit-editor-head">
                      <span className="unit-index-badge">#{idx + 1}</span>
                      <input
                        className="text-input-sm unit-heading-input"
                        value={unit.heading}
                        onChange={(e) =>
                          updateUnitInEditingDoc(unit.id, (u) => ({ ...u, heading: e.target.value }))
                        }
                      />
                      <div className="unit-editor-btns">
                        <button
                          className="btn-ghost-sm"
                          onClick={() => handleAiOrganizeUnit(unit)}
                          disabled={organizingUnitId === unit.id}
                        >
                          <Sparkles size={12} />
                          {organizingUnitId === unit.id ? '整理中...' : 'AI 整理'}
                        </button>
                        <button
                          className="icon-btn-sm"
                          title="拆分为两段"
                          onClick={() => handleSplitUnit(idx)}
                        >
                          <Scissors size={13} />
                        </button>
                        <button
                          className="icon-btn-sm"
                          title="与下一段合并"
                          onClick={() => handleMergeWithNext(idx)}
                          disabled={idx >= editingDoc.units.length - 1}
                        >
                          <Merge size={13} />
                        </button>
                        <button
                          className="icon-btn-sm"
                          title="上移"
                          onClick={() => handleMoveUnit(idx, -1)}
                          disabled={idx === 0}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          className="icon-btn-sm"
                          title="下移"
                          onClick={() => handleMoveUnit(idx, 1)}
                          disabled={idx >= editingDoc.units.length - 1}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          className="icon-btn-sm danger"
                          title="删除单元"
                          onClick={() => handleDeleteUnit(unit.id)}
                          disabled={editingDoc.units.length <= 1}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <textarea
                      className="typing-textarea"
                      rows={3}
                      value={unit.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateUnitInEditingDoc(unit.id, (u) => ({
                          ...u,
                          text: val,
                          sentences: splitIntoSentences(val),
                        }));
                      }}
                    />

                    <div className="unit-meta-grid">
                      <div>
                        <label>关键词（逗号分隔）</label>
                        <input
                          className="text-input-sm"
                          value={unit.keywords.join('，')}
                          onChange={(e) =>
                            updateUnitInEditingDoc(unit.id, (u) => ({
                              ...u,
                              keywords: e.target.value
                                .split(/[,，、\s]+/)
                                .map((s) => s.trim())
                                .filter(Boolean),
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label>记忆口诀</label>
                        <input
                          className="text-input-sm"
                          value={unit.mnemonic}
                          onChange={(e) =>
                            updateUnitInEditingDoc(unit.id, (u) => ({ ...u, mnemonic: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: 背诵任务 */}
          {tab === 'tasks' && (
            <div className="tasks-panel">
              <div className="task-creator-card">
                <div className="task-creator-head">
                  <h4>{editingTaskId ? '编辑背诵任务' : '新建背诵任务'}</h4>
                  {editingTaskId && (
                    <button className="btn-ghost-sm" onClick={handleCancelEditTask}>
                      取消编辑
                    </button>
                  )}
                </div>

                <div className="form-row-2">
                  <div className="task-field">
                    <span>任务名称</span>
                    <input
                      className="text-input"
                      placeholder="如：考前重点冲刺"
                      value={taskName}
                      onChange={(e) => setTaskName(e.target.value)}
                    />
                  </div>
                  <div className="task-field">
                    <span>关联背诵资料</span>
                    <select
                      className="select-input"
                      value={taskDocId}
                      onChange={(e) => {
                        setTaskDocId(e.target.value);
                        setTaskSelectedUnits([]);
                      }}
                    >
                      {documents.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}（{d.units.length} 段）
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedTaskDoc && (
                  <div className="task-field">
                    <span>选择指定段落（不勾选则默认全部段落）</span>
                    <div className="unit-check-wrap">
                      {selectedTaskDoc.units.map((u) => {
                        const checked = taskSelectedUnits.includes(u.id);
                        return (
                          <label key={u.id} className={`unit-check-chip ${checked ? 'checked' : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setTaskSelectedUnits((prev) =>
                                  checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                )
                              }
                            />
                            <span>{u.heading}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="task-footer-row">
                  <div className="task-goals-pair">
                    <div className="task-field">
                      <span>每日目标次数</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        className="text-input"
                        value={taskDailyCount}
                        onChange={(e) => setTaskDailyCount(Number(e.target.value) || 1)}
                      />
                    </div>
                    <div className="task-field">
                      <span>每日目标时长（分钟）</span>
                      <input
                        type="number"
                        min={5}
                        max={240}
                        className="text-input"
                        value={taskDailyMinutes}
                        onChange={(e) => setTaskDailyMinutes(Number(e.target.value) || 5)}
                      />
                    </div>
                  </div>

                  <div className="task-submit-group">
                    <button className="btn-primary" onClick={handleCreateTaskSubmit}>
                      <Plus size={14} /> {editingTaskId ? '保存修改' : '创建任务'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="task-list">
                {tasks.map((task) => {
                  const doc = documents.find((d) => d.id === task.documentId);
                  const units = doc ? doc.units.filter((u) => task.unitIds.includes(u.id)) : [];
                  const doneCount = units.filter((u) => u.mastery === 'mastered').length;
                  const pct = Math.round((doneCount / Math.max(1, units.length)) * 100);
                  return (
                    <div key={task.id} className="task-item-card">
                      <div className="task-item-info">
                        <div className="task-item-title">
                          {task.name}
                          <span className={`status-pill ${task.status}`}>
                            {task.status === 'active'
                              ? '进行中'
                              : task.status === 'paused'
                              ? '已暂停'
                              : '已完成'}
                          </span>
                        </div>
                        <div className="task-item-meta">
                          资料：{doc?.title || '已删除'} · 已掌握 {doneCount}/{units.length} 段 ({pct}%) · 每日目标{' '}
                          {task.dailyGoalCount} 次 / {task.dailyGoalMinutes} 分钟
                        </div>
                        <div className="progress-bar-thin">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="task-item-actions">
                        <button
                          className="btn-primary-sm"
                          onClick={() => {
                            onStartTask(task);
                            onClose();
                          }}
                        >
                          <Play size={12} /> 执行
                        </button>
                        <button
                          className="btn-ghost-sm"
                          onClick={() => handleStartEditTask(task)}
                          title="编辑任务"
                        >
                          <Edit3 size={12} /> 编辑
                        </button>
                        <button
                          className="btn-ghost-sm"
                          onClick={() =>
                            onUpdateTask({
                              ...task,
                              status: task.status === 'active' ? 'paused' : 'active',
                              updatedAt: Date.now(),
                            })
                          }
                        >
                          {task.status === 'active' ? <Pause size={12} /> : <Play size={12} />}
                          {task.status === 'active' ? '暂停' : '继续'}
                        </button>
                        <button
                          className="icon-btn-sm danger"
                          onClick={() => onDeleteTask(task.id)}
                          title="删除任务"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: 专项复习 */}
          {tab === 'review' && (
            <div className="review-panel">
              <div className="review-banner">
                <Flame size={18} />
                <div>
                  <strong>自适应专项复习队列</strong>
                  <p>系统已根据「不会背」「不熟悉」、历史错误次数与艾宾浩斯复习时间自动排序。</p>
                </div>
              </div>

              {topMissedWords.length > 0 && (
                <div className="missed-words-card">
                  <div className="missed-words-head">
                    <strong>高频易漏词本（默写自动汇总）</strong>
                    <span className="muted-hint">点击词条直接跳到对应考点强化</span>
                  </div>
                  <div className="missed-words-chips">
                    {topMissedWords.map((item) => (
                      <button
                        key={item.word}
                        type="button"
                        className="missed-word-chip"
                        title={`来自「${item.heading}」· 累计漏背 ${item.count} 次`}
                        onClick={() => {
                          onSelectToRecite(item.documentId, item.unitIndex, 'typing');
                          onClose();
                        }}
                      >
                        <span>{item.word}</span>
                        <span className="missed-word-count">×{item.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reviewQueue.length === 0 ? (
                <div className="empty-state">
                  <CheckCircle2 size={28} />
                  <p>太棒了！当前所有知识点均已掌握且暂无到期复习项。</p>
                </div>
              ) : (
                <div className="review-list">
                  {reviewQueue.map((item) => (
                    <div key={`${item.documentId}_${item.unit.id}`} className="review-item-card">
                      <div>
                        <div className="review-item-title">
                          {item.unit.heading}
                          <span className="review-reason">{item.reason}</span>
                        </div>
                        <div className="review-item-doc">
                          来自：{item.documentTitle} · {item.unit.text.slice(0, 42)}…
                        </div>
                      </div>
                      <div className="review-item-actions">
                        <button
                          className="btn-ghost-sm"
                          onClick={() => {
                            onSelectToRecite(item.documentId, item.unitIndex, 'typing');
                            onClose();
                          }}
                        >
                          打字强化
                        </button>
                        <button
                          className="btn-primary-sm"
                          onClick={() => {
                            onSelectToRecite(item.documentId, item.unitIndex, 'ai');
                            onClose();
                          }}
                        >
                          AI 带背
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: 学习进度与记录 */}
          {tab === 'analytics' && (
            <div className="analytics-panel">
              <div className="stats-grid">
                <div className="stat-card">
                  <span className="stat-label">今日背诵次数</span>
                  <strong className="stat-val">
                    {analytics.todayCount} / {analytics.goalCount}
                  </strong>
                </div>
                <div className="stat-card">
                  <span className="stat-label">今日学习时长</span>
                  <strong className="stat-val">
                    {analytics.todayMinutes} / {analytics.goalMinutes} 分
                  </strong>
                </div>
                <div className="stat-card">
                  <span className="stat-label">总体掌握率</span>
                  <strong className="stat-val">
                    {Math.round((analytics.mastered / Math.max(1, analytics.totalUnits)) * 100)}%
                  </strong>
                </div>
                <div className="stat-card">
                  <span className="stat-label">待强化知识点</span>
                  <strong className="stat-val">{analytics.unlearned + analytics.unfamiliar}</strong>
                </div>
              </div>

              <div className="mastery-breakdown">
                <div className="breakdown-label">
                  <span>已掌握 {analytics.mastered}</span>
                  <span>不熟悉 {analytics.unfamiliar}</span>
                  <span>不会背 {analytics.unlearned}</span>
                </div>
                <div className="stacked-bar">
                  <div
                    className="bar-mastered"
                    style={{ width: `${(analytics.mastered / Math.max(1, analytics.totalUnits)) * 100}%` }}
                  />
                  <div
                    className="bar-unfamiliar"
                    style={{ width: `${(analytics.unfamiliar / Math.max(1, analytics.totalUnits)) * 100}%` }}
                  />
                  <div
                    className="bar-unlearned"
                    style={{ width: `${(analytics.unlearned / Math.max(1, analytics.totalUnits)) * 100}%` }}
                  />
                </div>
              </div>

              <h4 className="section-subhead">最近学习记录（{records.length} 条）</h4>
              <div className="records-list">
                {records.length === 0 ? (
                  <p className="muted-hint">暂无学习记录，完成打字复述、AI 带背或标记掌握度后将自动记录。</p>
                ) : (
                  records.slice(0, 30).map((r) => (
                    <div key={r.id} className="record-row">
                      <div className="record-main">
                        <strong>{r.unitHeading}</strong>
                        <span className="record-doc">（{r.documentTitle}）</span>
                        {typeof r.accuracy === 'number' && (
                          <span className="record-acc">得分 {r.accuracy}%</span>
                        )}
                      </div>
                      <div className="record-sub">
                        <span>{new Date(r.timestamp).toLocaleString()}</span>
                        {r.aiFeedback && <span className="record-fb">· {r.aiFeedback}</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
