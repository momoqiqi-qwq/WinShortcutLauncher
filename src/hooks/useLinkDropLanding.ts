import { useEffect, useRef, useState } from 'react';
import { markLanded, useLinkDrop } from '../lib/linkDrop';
import { describeLanding, landLinkDropItems } from '../lib/linkDropLanding';
import { landingRetryDelay, LANDING_MAX_ATTEMPTS } from '../lib/linkDropRetry';
import { publishLinkDropTargets, startLinkDropTargetSync } from '../lib/linkDropTargets';
import { showLauncherNotice } from '../lib/notify';

// v267: 收件箱里「带落点」的条目自动写进目标子目录。
//
// 只做一次落地：落地成功（或目标目录里已经有同一个链接）就回填 landedAt，
// 之后无论快照怎么变都不会再动它。
//
// v269: 失败按 landingRetryDelay 的节奏重试（1.5s / 5s / 15s / 45s），用完 5 次停手。
// 老写法是「每来一份新快照就重试一次」，而 set_targets 自己也会推快照，
// 三次额度能在半秒内烧光，一过性失败（配置还没读出来）就永久卡住。

interface Attempt {
  count: number;
  nextAt: number;
}

export function useLinkDropLanding() {
  const snapshot = useLinkDrop();
  const attempts = useRef(new Map<string, Attempt>());
  const running = useRef(new Set<string>());
  const [tick, setTick] = useState(0);

  // 配置树跟着配置变化同步；扩展连上时再兜一次（它可能比启动器晚起来）。
  useEffect(() => startLinkDropTargetSync(), []);
  const clients = snapshot.clients;
  useEffect(() => {
    if (clients > 0) void publishLinkDropTargets();
  }, [clients]);

  const items = snapshot.items;
  useEffect(() => {
    const now = Date.now();
    const candidates = items.filter(
      (item) =>
        item.target &&
        !item.landedAt &&
        !running.current.has(item.id) &&
        (attempts.current.get(item.id)?.count ?? 0) < LANDING_MAX_ATTEMPTS,
    );
    if (!candidates.length) return;

    const ready = candidates.filter((item) => (attempts.current.get(item.id)?.nextAt ?? 0) <= now);
    if (!ready.length) {
      // 全在等重试：定一个最近的闹钟把自己叫醒，否则只有等新快照才会再试。
      const soonest = Math.min(...candidates.map((item) => attempts.current.get(item.id)?.nextAt ?? now));
      const wait = Math.max(300, Math.min(60000, soonest - now));
      const timer = window.setTimeout(() => setTick((value) => value + 1), wait);
      return () => window.clearTimeout(timer);
    }

    ready.forEach((item) => running.current.add(item.id));
    void (async () => {
      try {
        const outcome = await landLinkDropItems(ready);
        // 目标目录里已经有同一个链接的，也算处理完：不该继续挂着重试。
        const done = [...outcome.landed, ...outcome.duplicates];
        if (done.length) {
          await markLanded(done);
          for (const id of done) attempts.current.delete(id);
        }
        const message = describeLanding(outcome, ready);
        if (message) showLauncherNotice(message);

        const failed = new Set(outcome.failed.map((entry) => entry.id));
        for (const item of ready) {
          if (!failed.has(item.id)) continue;
          const count = (attempts.current.get(item.id)?.count ?? 0) + 1;
          const delay = landingRetryDelay(count);
          attempts.current.set(item.id, { count, nextAt: delay === null ? Number.POSITIVE_INFINITY : Date.now() + delay });
          if (delay === null) {
            showLauncherNotice('有 1 条链接试了 ' + count + ' 次都落不了地：' + (outcome.failed.find((entry) => entry.id === item.id)?.reason ?? '未知原因'), { durationMs: 6000 });
          }
        }
      } finally {
        ready.forEach((item) => running.current.delete(item.id));
      }
    })();
  }, [items, tick]);
}
