/**
 * v233: 系统剪贴板里的「图片写入 / 文本读回」。
 *
 * 用途：Quicker 的「剪贴板取回」模式。
 * 动作库里现成的 OCR 动作大多是从剪贴板读图、把识别结果再复制回剪贴板 ——
 * 所以只要我们把图塞进剪贴板、让动作跑完，再自己把文本读回来，
 * 就**不需要**用户去自建一个「能接图片路径、还能返回文本」的包装动作。
 *
 * 只走 WebView 的 `navigator.clipboard`：WebView2 里这条通路是 Chromium 原生的，
 * 不经过 Tauri 插件，也就没有额外权限弹窗（调用发生在用户双击之后，算用户手势）。
 */

function imageTypeFromPath(path: string): string {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'bmp':
      return 'image/bmp';
    case 'webp':
      return 'image/webp';
    default:
      return 'image/png';
  }
}

/**
 * 剪贴板对图片格式的支持并不一致（Chromium 在 Windows 上只保证 png 能写进去），
 * 所以真遇到不认的格式就转一次 png —— 比直接失败强。
 */
async function toPngBlob(blob: Blob): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/png');
    });
  } catch {
    return null;
  }
}

/** 把一张图片放进系统剪贴板。`url` 是 WebView 能 fetch 的地址（convertFileSrc 出来的那种）。 */
export async function putImageOnClipboard(url: string, pathHint?: string): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('这个环境不支持把图片放进剪贴板');
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读不到这张图（HTTP ${response.status}）`);
  const raw = await response.blob();
  const type =
    raw.type && raw.type.startsWith('image/') ? raw.type : imageTypeFromPath(pathHint ?? url);

  try {
    await navigator.clipboard.write([new ClipboardItem({ [type]: raw })]);
    return;
  } catch {
    // 格式不被接受 —— 转成 png 再来一次。
  }

  const png = await toPngBlob(raw);
  if (!png) throw new Error(`剪贴板不接受 ${type} 格式的图片`);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** 读回剪贴板里的纯文本。没有文本时返回空串。 */
export async function readClipboardText(): Promise<string> {
  if (!navigator.clipboard?.readText) throw new Error('这个环境不支持读取剪贴板');
  const text = await navigator.clipboard.readText();
  return (text ?? '').replace(/\r\n/g, '\n');
}
