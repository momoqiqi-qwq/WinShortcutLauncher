import { useAppStore } from '../../stores/appStore';
import { usePresenceTransition } from '../../hooks/usePresenceTransition';
import { useLinkDrop } from '../../lib/linkDrop';
import { LinkDropPanel } from './LinkDropPanel';

// v260: 收件箱外壳 —— 只负责「淡出后再卸载」和订阅快照，具体渲染在 LinkDropPanel。
export function LinkDrop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const snapshot = useLinkDrop();
  const reduceMotion = useAppStore((state) => state.experience.reduceMotion);
  const presence = usePresenceTransition(open, reduceMotion ? 0 : 200);
  if (!presence.rendered) return null;
  return <LinkDropPanel open={open} closing={presence.closing} snapshot={snapshot} onClose={onClose} />;
}
