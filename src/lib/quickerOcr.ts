/**
 * v232: Quicker 取字后端（可选）。
 *
 * Quicker 的本地 HTTP API（`设置 → 连接 → HTTP / WebSocket服务`）只接受
 * copy / paste / inputtext / input / open / action 这几种 operation，**没有 ocr**。
 * 所以取字必须走 `operation:"action"`：在 Quicker 里准备一个装了「识字」步骤的动作，
 * 把图片路径作为参数传进去，动作结束时把识别文本作为返回值带出来。
 *
 * 这一层只负责三件事：把设置清洗干净、拼出请求、把回包翻译成人话。
 * 真正的网络请求在 `src-tauri/src/quicker_ocr.rs` 里（走 reqwest，绕开 WebView 的跨域）。
 */

import type { QuickerOcrConfig } from '../utils/v16Types';

/** Quicker 文档里的默认值：端口 668、默认开启安全连接。 */
export const QUICKER_OCR_DEFAULT: QuickerOcrConfig = {
  port: 668,
  secure: true,
  token: '',
  action: '',
  maxWaitMs: 30_000,
  delivery: 'returnValue',
};

/** 文档写死的正文上限（字节）。 */
export const QUICKER_OCR_MAX_BODY_BYTES = 32_000;

export function normalizeQuickerOcr(raw: Partial<QuickerOcrConfig> | null | undefined): QuickerOcrConfig {
  const port = Math.round(Number(raw?.port));
  const maxWaitMs = Math.round(Number(raw?.maxWaitMs));
  return {
    port: Number.isFinite(port) && port > 0 ? Math.min(port, 65_535) : QUICKER_OCR_DEFAULT.port,
    // 只有明确的 false 才算关掉安全连接 —— 老配置里没有这个字段时按默认值走。
    secure: raw?.secure !== false,
    token: typeof raw?.token === 'string' ? raw.token.trim() : '',
    action: typeof raw?.action === 'string' ? raw.action.trim() : '',
    maxWaitMs:
      Number.isFinite(maxWaitMs) && maxWaitMs > 0
        ? Math.min(Math.max(maxWaitMs, 1_000), 60_000)
        : QUICKER_OCR_DEFAULT.maxWaitMs,
    // v233：只有明确写了 clipboard 才走剪贴板；老配置 / 写错一律按返回值。
    delivery: raw?.delivery === 'clipboard' ? 'clipboard' : 'returnValue',
  };
}

/**
 * 安全连接开着的时候地址不是 127.0.0.1，而是 Quicker 自己的域名
 * `127-0-0-1.lan.quicker.cc`（证书按这个域名签的），照文档来。
 */
export function quickerOcrEndpoint(port: number, secure: boolean): string {
  const safePort = Number.isFinite(port) && port > 0 ? Math.round(port) : QUICKER_OCR_DEFAULT.port;
  return secure
    ? `https://127-0-0-1.lan.quicker.cc:${safePort}/api/exec`
    : `http://127.0.0.1:${safePort}/api/exec`;
}

/** 配置齐了才有资格走 Quicker：令牌和动作 ID 缺一个都跑不起来。 */
export function quickerOcrReady(config: QuickerOcrConfig): boolean {
  return config.token.length > 0 && config.action.length > 0;
}

export interface QuickerOcrRequest {
  operation: 'action';
  action: string;
  data: string;
  wait: true;
  maxWaitMs: number;
  dataType: 'text';
  source: string;
}

/**
 * 拼请求正文。字段名和取值都按文档来，不要加文档没写的键 ——
 * Quicker 对未知字段是直接 400 的。
 */
export function buildQuickerOcrBody(config: QuickerOcrConfig, sourcePath: string): QuickerOcrRequest {
  return {
    operation: 'action',
    action: config.action.trim(),
    data: sourcePath,
    wait: true,
    maxWaitMs: Math.min(Math.max(Math.round(config.maxWaitMs), 1_000), 60_000),
    dataType: 'text',
    source: 'yue-launcher',
  };
}

/** 预估正文字节数，超了就别发（413 是白跑一趟）。 */
export function quickerOcrBodyBytes(body: QuickerOcrRequest): number {
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export interface QuickerOcrTextResult {
  text: string;
  lineCount: number;
}

/**
 * 从回包里取文本。
 *
 * 成功长这样：`{"ok":true,"result":{"status":"completed","data":"...识别结果..."}}`，
 * `data` 也可能是字符串数组（动作用「返回多个值」的方式给结果）。
 * **HTTP 200 不代表成功** —— 成败只看 `ok`。
 */
export function readQuickerOcrText(payload: unknown): QuickerOcrTextResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as { ok?: unknown; result?: unknown };
  if (root.ok !== true) return null;
  const result = root.result;
  if (!result || typeof result !== 'object') return null;
  const data = (result as { data?: unknown }).data;
  let text = '';
  if (typeof data === 'string') {
    text = data;
  } else if (Array.isArray(data)) {
    // 动作「返回多个值」时是数组，空串是没填的那种值，直接丢掉免得留空行。
    text = data
      .filter((piece): piece is string => typeof piece === 'string' && piece.trim().length > 0)
      .join('\n');
  }
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) return null;
  const lineCount = trimmed.split('\n').filter((line) => line.trim().length > 0).length;
  return { text: trimmed, lineCount };
}

/** 失败时把 code/message 翻成能直接显示的一句话。 */
export function describeQuickerOcrError(payload: unknown, httpStatus?: number): string {
  if (payload && typeof payload === 'object') {
    const error = (payload as { error?: unknown }).error;
    if (error && typeof error === 'object') {
      const code = String((error as { code?: unknown }).code ?? '').trim();
      const message = String((error as { message?: unknown }).message ?? '').trim();
      if (code === 'WAIT_TIMEOUT') return '动作超时了：把「最长等待」调大，或检查动作里是不是卡在确认框上';
      if (message) return code ? `${message}（${code}）` : message;
      if (code) return code;
    }
  }
  switch (httpStatus) {
    case 400:
      return '请求被拒（400）：动作 ID 或参数不对';
    case 401:
      return '令牌不对（401）：回到 Quicker 设置里重新生成并粘贴';
    case 403:
      return '只允许本机访问（403）：把「允许其他设备访问」关掉';
    case 404:
      return 'HTTP API 没开或地址不对（404）：检查设置里是否已启用并点了「应用设置」';
    case 405:
      return '只接受 POST（405）';
    case 413:
      return '请求正文超过 32KB（413）';
    case 429:
      return 'Quicker 正忙（429）：稍等一下再试';
    case 503:
      return 'Quicker 服务退出了（503）：确认 Quicker 还在运行';
    default:
      return httpStatus ? `请求失败（HTTP ${httpStatus}）` : '请求失败：拿不到 Quicker 的回包';
  }
}
