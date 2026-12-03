import { describe, expect, it } from 'vitest';
import {
  QUICKER_OCR_DEFAULT,
  buildQuickerOcrBody,
  describeQuickerOcrError,
  normalizeQuickerOcr,
  quickerOcrBodyBytes,
  quickerOcrEndpoint,
  quickerOcrReady,
  readQuickerOcrText,
} from '../quickerOcr';

describe('normalizeQuickerOcr（配置清洗）', () => {
  it('空配置回落到默认值：668 端口、安全连接、30 秒', () => {
    expect(normalizeQuickerOcr(undefined)).toEqual(QUICKER_OCR_DEFAULT);
    expect(normalizeQuickerOcr(null)).toEqual(QUICKER_OCR_DEFAULT);
    expect(normalizeQuickerOcr({})).toEqual(QUICKER_OCR_DEFAULT);
  });

  it('端口与等待时间夹在可用区间，非法值退回默认', () => {
    expect(normalizeQuickerOcr({ port: 70000 }).port).toBe(65535);
    expect(normalizeQuickerOcr({ port: -1 }).port).toBe(QUICKER_OCR_DEFAULT.port);
    expect(normalizeQuickerOcr({ port: Number.NaN }).port).toBe(QUICKER_OCR_DEFAULT.port);
    expect(normalizeQuickerOcr({ maxWaitMs: 10 }).maxWaitMs).toBe(1000);
    expect(normalizeQuickerOcr({ maxWaitMs: 999999 }).maxWaitMs).toBe(60000);
  });

  it('令牌和动作 ID 去首尾空格；secure 只有明确 false 才算关', () => {
    const config = normalizeQuickerOcr({ token: '  ak-123  ', action: '  act-9 ', secure: false });
    expect(config.token).toBe('ak-123');
    expect(config.action).toBe('act-9');
    expect(config.secure).toBe(false);
    expect(normalizeQuickerOcr({ secure: true }).secure).toBe(true);
    expect(normalizeQuickerOcr({} as any).secure).toBe(true);
  });

  it('取回方式只有明确写 clipboard 才走剪贴板，其余按返回值（v233）', () => {
    expect(normalizeQuickerOcr({}).delivery).toBe('returnValue');
    expect(normalizeQuickerOcr({ delivery: 'clipboard' }).delivery).toBe('clipboard');
    expect(normalizeQuickerOcr({ delivery: 'returnValue' }).delivery).toBe('returnValue');
    // 老配置 / 拼错的值 / null 一律回落到返回值，别让它把经验证的那条路关掉。
    expect(normalizeQuickerOcr({ delivery: 'Clipboard' } as any).delivery).toBe('returnValue');
    expect(normalizeQuickerOcr({ delivery: null } as any).delivery).toBe('returnValue');
    expect(QUICKER_OCR_DEFAULT.delivery).toBe('returnValue');
  });
});

describe('quickerOcrEndpoint（地址）', () => {
  it('安全连接用 Quicker 的域名，关闭后走本机 IP', () => {
    expect(quickerOcrEndpoint(668, true)).toBe('https://127-0-0-1.lan.quicker.cc:668/api/exec');
    expect(quickerOcrEndpoint(668, false)).toBe('http://127.0.0.1:668/api/exec');
    expect(quickerOcrEndpoint(0, false)).toBe('http://127.0.0.1:668/api/exec');
  });
});

describe('quickerOcrReady（能不能用）', () => {
  it('令牌和动作 ID 缺一个都不算就绪', () => {
    expect(quickerOcrReady(QUICKER_OCR_DEFAULT)).toBe(false);
    expect(quickerOcrReady({ ...QUICKER_OCR_DEFAULT, token: 'ak' })).toBe(false);
    expect(quickerOcrReady({ ...QUICKER_OCR_DEFAULT, action: 'act' })).toBe(false);
    expect(quickerOcrReady({ ...QUICKER_OCR_DEFAULT, token: 'ak', action: 'act' })).toBe(true);
  });
});

describe('buildQuickerOcrBody（请求正文）', () => {
  const config = normalizeQuickerOcr({ token: 'ak', action: ' act-9 ', maxWaitMs: 12000 });

  it('只发文档认识的字段，operation 固定 action', () => {
    const body = buildQuickerOcrBody(config, 'D:/pics/a.png');
    expect(body).toEqual({
      operation: 'action',
      action: 'act-9',
      data: 'D:/pics/a.png',
      wait: true,
      maxWaitMs: 12000,
      dataType: 'text',
      source: 'yue-launcher',
    });
  });

  it('正文远小于 32000 字节上限', () => {
    expect(quickerOcrBodyBytes(buildQuickerOcrBody(config, 'C:/very/long/path/'.padEnd(200, 'x') + '.png'))).toBeLessThan(32000);
  });
});

describe('readQuickerOcrText（回包取字）', () => {
  it('ok:true 且 data 是字符串', () => {
    const result = readQuickerOcrText({ ok: true, result: { status: 'completed', data: '第一行\r\n第二行\n' } });
    expect(result).toEqual({ text: '第一行\n第二行', lineCount: 2 });
  });

  it('data 是字符串数组时按行拼起来', () => {
    const result = readQuickerOcrText({ ok: true, result: { data: ['甲', '', '乙'] } });
    expect(result).toEqual({ text: '甲\n乙', lineCount: 2 });
  });

  it('HTTP 200 但 ok:false 一律当失败', () => {
    expect(readQuickerOcrText({ ok: false, error: { code: 'WAIT_TIMEOUT', message: '超时' } })).toBeNull();
  });

  it('没有 data、空字符串、非对象都返回 null', () => {
    expect(readQuickerOcrText({ ok: true, result: { status: 'completed' } })).toBeNull();
    expect(readQuickerOcrText({ ok: true, result: { data: '   ' } })).toBeNull();
    expect(readQuickerOcrText('nope')).toBeNull();
    expect(readQuickerOcrText(null)).toBeNull();
  });
});

describe('describeQuickerOcrError（错误翻译）', () => {
  it('优先用回包里的 message 和 code', () => {
    expect(describeQuickerOcrError({ ok: false, error: { code: 'BAD_ACTION', message: '动作不存在' } })).toBe('动作不存在（BAD_ACTION）');
  });

  it('超时有专门说法', () => {
    expect(describeQuickerOcrError({ ok: false, error: { code: 'WAIT_TIMEOUT' } })).toContain('超时');
  });

  it('没有回包时按 HTTP 码给能照做的提示', () => {
    expect(describeQuickerOcrError(null, 401)).toContain('令牌');
    expect(describeQuickerOcrError(null, 404)).toContain('HTTP API');
    expect(describeQuickerOcrError(undefined, 429)).toContain('忙');
    expect(describeQuickerOcrError(null)).toContain('回包');
  });
});
