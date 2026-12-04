import React, { useState } from 'react';
import { FileUp, X, ClipboardPaste } from 'lucide-react';
import { SourceType } from '../types';

interface QuickImportModalProps {
  categories: string[];
  onImportText: (title: string, content: string, category: string, sourceType: SourceType) => void;
  onImportFiles: () => Promise<void>;
  onClose: () => void;
}

export const QuickImportModal: React.FC<QuickImportModalProps> = ({
  categories,
  onImportText,
  onImportFiles,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(categories[0] || '默认分类');
  const [content, setContent] = useState('');
  const [importingFile, setImportingFile] = useState(false);

  const handleSubmit = () => {
    if (!content.trim()) return;
    const autoTitle = title.trim() || content.trim().split('\n')[0].replace(/^#+\s*/, '').slice(0, 20);
    onImportText(autoTitle, content, category, 'text');
    onClose();
  };

  const handlePickFile = async () => {
    setImportingFile(true);
    try {
      await onImportFiles();
      onClose();
    } finally {
      setImportingFile(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setContent((prev) => (prev ? `${prev}\n${text}` : text));
    } catch {
      // Clipboard API may be restricted in non-focused state
    }
  };

  return (
    <div className="modal-backdrop no-drag" onClick={onClose}>
      <div className="modal-card quick-import-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>快速导入</h3>
          <button className="icon-btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <button type="button" className="quick-file-drop" onClick={handlePickFile}>
            <FileUp size={16} />
            <span className="quick-file-title">
              {importingFile ? '正在解析文件...' : '选择或拖入 PDF / Word / TXT / Markdown'}
            </span>
          </button>

          <div className="form-row-2">
            <input
              className="text-input"
              placeholder="标题（留空自动取首行）"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <select
              className="select-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="textarea-header">
            <span>正文内容（空行自动分段）</span>
            <button type="button" className="btn-ghost-sm" onClick={handlePasteClipboard}>
              <ClipboardPaste size={12} /> 读取剪贴板
            </button>
          </div>

          <textarea
            className="typing-textarea quick-import-textarea"
            placeholder="粘贴需要背诵的文章、知识点、古诗文或英语段落..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>

        <div className="modal-footer">
          <button className="btn-ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={handleSubmit} disabled={!content.trim()}>
            立即开始背诵
          </button>
        </div>
      </div>
    </div>
  );
};
