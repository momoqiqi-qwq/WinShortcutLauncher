import { useMemo } from 'react';
import { ListOrdered, StickyNote } from 'lucide-react';
import type { Directory } from '../../../types';
import { NoteContextMenu } from '../../ContextMenu/NoteContextMenu';
import { splitNoteColorSegments } from '../../../lib/noteTextColors';
import { useNoteEditorController } from './useNoteEditorController';

interface NoteEditorProps {
  directory: Directory;
}

export function NoteEditor({ directory }: NoteEditorProps) {
  const controller = useNoteEditorController({ directory });
  const {
    noteSettings,
    displayNote,
    presentationMode,
    readOnly,
    linkedReadOnly,
    saveStatus,
    showLineNumbers,
    lineNumbers,
    lineRowHeights,
    editorStyle,
    textareaRef,
    lineGutterRef,
    colorLayerRef,
    colorRuns,
    noteMenu,
    toggleLineNumbers,
    jumpToLine,
    handleChange,
    handleScroll,
    commitDraft,
    handleMouseDown,
    handleClick,
    openContextMenu,
    insertSeparator,
    annotateDialFlags,
    applyNoteColor,
    clearNoteColor,
    closeMenu,
    setSeparatorLength,
    dashSeparator,
    starSeparator,
  } = controller;

  // v236: 演示模式下正文是遮罩后的假文字，颜色区间对不上，直接不画颜色。
  const colorSegments = useMemo(
    () => splitNoteColorSegments(displayNote, presentationMode ? [] : colorRuns),
    [displayNote, presentationMode, colorRuns],
  );
  // 末尾换行时，浏览器不会为最后一个空行留高度 —— 补一个零宽字符让两层的行数一致。
  const needTrailingSpacer = colorSegments.length === 0 || displayNote.endsWith('\n');

  return (
    <div
      className={`notes-panel ${noteSettings.showTitle === false ? 'notes-title-hidden' : ''} ${presentationMode ? 'notes-presentation-mode' : ''}`}
      style={editorStyle}
      onMouseDown={(event) => {
        if (!(event.target as HTMLElement).closest('.menu-surface')) closeMenu();
      }}
    >
      <div className="notes-title-row">
        {noteSettings.showTitle !== false ? (
          <div className="notes-title"><StickyNote size={18} />{directory.name || '便签'}</div>
        ) : <span />}
        <div className="notes-title-actions">
          {presentationMode ? (
            <span className="notes-save-status presentation" title="演示模式下便签只读，正文只显示前 3 位；关掉演示模式即可恢复全文">演示模式 · 正文已隐藏</span>
          ) : (
            <span className={`notes-save-status ${saveStatus}`} title={linkedReadOnly ? '正文跟随源便签；右键子目录定位到源后修改' : undefined}>{linkedReadOnly ? '链接便签 · 只读' : saveStatus === 'pending' ? '等待保存' : '已保存'}</span>
          )}
          {!presentationMode && (
          <button
          type="button"
          className={`notes-line-toggle ${showLineNumbers ? 'active' : ''}`}
          title={showLineNumbers ? '隐藏每行行号' : '显示每行行号'}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={toggleLineNumbers}
        >
          <ListOrdered size={15} />
          <span>{showLineNumbers ? '行号开' : '行号关'}</span>
          </button>
          )}
        </div>
      </div>
      <div className={`notes-editor-wrap ${showLineNumbers ? 'with-line-numbers' : ''}`}>
        {showLineNumbers && (
          <div ref={lineGutterRef} className="notes-line-number-gutter" aria-label="便签行号，点击数字跳转到对应行">
            {lineNumbers.map((line) => {
              const rowHeight = lineRowHeights[line - 1];
              return (
                <button
                  key={line}
                  type="button"
                  className="notes-line-number"
                  style={rowHeight ? { height: `${rowHeight}px` } : undefined}
                  title={`跳转到第 ${line} 行`}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    jumpToLine(line);
                  }}
                >
                  {line}
                </button>
              );
            })}
          </div>
        )}
        <div className={`notes-text-stack ${noteSettings.wrap === false ? 'wrap-off' : ''}`}>
          {/* v236: 颜色层在 textarea 底下，textarea 的文字设成透明，颜色由这一层画出来。 */}
          <div className="notes-color-layer" aria-hidden="true">
            <div ref={colorLayerRef} className="notes-color-inner">
              {colorSegments.map((segment, index) => (
                <span key={index} style={segment.color ? { color: segment.color } : undefined}>{segment.text}</span>
              ))}
              {needTrailingSpacer ? '\u200b' : null}
            </div>
          </div>
          <textarea
            ref={textareaRef}
            className="notes-textarea"
            placeholder="在这里写作、记录临时想法。便签不会出现在「全部」标签里。"
            value={displayNote}
            readOnly={readOnly}
            onChange={(event) => handleChange(event.target.value)}
            onScroll={handleScroll}
            onBlur={commitDraft}
            onMouseDown={handleMouseDown}
            onClick={handleClick}
            onContextMenu={openContextMenu}
            wrap={noteSettings.wrap === false ? 'off' : 'soft'}
            spellCheck={false}
          />
        </div>
      </div>
      {noteMenu && !readOnly && (
        <NoteContextMenu
          x={noteMenu.x}
          y={noteMenu.y}
          separatorLength={noteSettings.separatorLength}
          dashSeparator={dashSeparator}
          starSeparator={starSeparator}
          onSeparatorLengthChange={setSeparatorLength}
          onInsertSeparator={insertSeparator}
          onAnnotateDialCodes={annotateDialFlags}
          onApplyNoteColor={applyNoteColor}
          onClearNoteColor={clearNoteColor}
          activeNoteColor={noteMenu.activeColor}
          noteColorTarget={noteMenu.colorTarget}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
