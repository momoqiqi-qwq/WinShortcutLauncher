export function isPreviewTitleDrag(event: {
  button: number;
  detail: number;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return event.button === 0 && event.detail === 2
    && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}

export function copiedTextNotice(text: string): string {
  return `已复制 ${[...text].length} 个字符：\n${text}`;
}
