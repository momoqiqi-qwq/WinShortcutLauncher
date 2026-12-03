// v269: 落地失败之后的重试节奏。
//
// 为什么要节奏：收件箱每次变化（收到新链接、前端重推目录树、标已读）都会推一份新快照，
// 旧的写法一失败就 next snapshot 立刻重试，三次额度在半秒内烧完 —— 遇到「配置还没读出来」
// 这种一过性原因就永久卡在未落地。现在改成拉长的等待，前几次给短间隔（能救一过性失败），
// 后面越等越久，用完就停，也不会一直占着 CPU。

/** 最多试几次（含第一次）。 */
export const LANDING_MAX_ATTEMPTS = 5;

/** 第 1 次失败之后等 1.5s，2 → 5s，3 → 15s，4 → 45s，第 5 次失败就不再试。 */
const DELAYS = [1500, 5000, 15000, 45000];

/** attempts = 已经失败过的次数；返回还要等多少毫秒，null 表示放弃。 */
export function landingRetryDelay(attempts: number): number | null {
  if (attempts <= 0) return 0;
  if (attempts >= LANDING_MAX_ATTEMPTS) return null;
  return DELAYS[Math.min(attempts - 1, DELAYS.length - 1)];
}
