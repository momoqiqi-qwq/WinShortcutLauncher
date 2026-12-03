import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { readRichText, renderRichText, sanitizeRichText, type RichTextValue } from '../lib/richText';

interface RichTextEditorProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange' | 'onInput' | 'onPaste' | 'children'> {
  value: RichTextValue;
  editable: boolean;
  onChange?: (value: RichTextValue) => void;
  autoFocus?: boolean;
}

export const RichTextEditor = forwardRef<HTMLDivElement, RichTextEditorProps>(function RichTextEditor(
  { value, editable, onChange, autoFocus, onKeyDown, ...props }, ref,
) {
  const elementRef = useRef<HTMLDivElement>(null);
  const lastValueRef = useRef<RichTextValue | null>(null);
  useImperativeHandle(ref, () => elementRef.current!);

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    // 编辑产生的回传不重写 DOM，避免输入法、光标和撤销栈被 React 更新打断。
    if (lastValueRef.current?.text !== value.text || lastValueRef.current?.html !== value.html) renderRichText(element, value);
    lastValueRef.current = value;
  }, [value.text, value.html]);

  useLayoutEffect(() => {
    if (autoFocus && editable) elementRef.current?.focus();
  }, [autoFocus, editable]);

  function emitChange() {
    const element = elementRef.current;
    if (!editable || !element) return;
    const next = readRichText(element);
    lastValueRef.current = next;
    onChange?.(next);
  }

  return <div
    {...props}
    ref={elementRef}
    contentEditable={editable}
    suppressContentEditableWarning
    role="textbox"
    aria-multiline="true"
    aria-readonly={!editable}
    spellCheck={false}
    onInput={emitChange}
    onKeyDown={(event) => {
      onKeyDown?.(event);
      // v254: 正在改字时按键不再往上冒泡。外层项目卡片挂着 dnd-kit 的 KeyboardSensor，
      // 它把 Enter / 空格当成「开始拖动这张卡」并 preventDefault —— 于是文本框里按回车
      // 根本换不了行。Escape / Ctrl+Enter 由调用方在这个回调里先处理。
      if (editable && !event.defaultPrevented) event.stopPropagation();
    }}
    onPaste={(event) => {
      if (!editable) return;
      event.preventDefault();
      event.stopPropagation();
      const html = sanitizeRichText(event.clipboardData.getData('text/html'));
      document.execCommand(html ? 'insertHTML' : 'insertText', false, html ?? event.clipboardData.getData('text/plain'));
      emitChange();
    }}
    onDrop={(event) => {
      // 外部拖入仍由项目原有的原生拖放链路处理，不接受未经检查的 HTML。
      event.preventDefault();
    }}
  />;
});
