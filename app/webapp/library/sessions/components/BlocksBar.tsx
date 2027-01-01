import type { SessionBlock } from '@/lib/services/sessionsService';
import { isBlockEmpty } from '@/lib/sessionPlan';
import { blockMeta } from '../constants';

/** La séance en une ligne : un segment par bloc, pâle tant que le bloc est à préparer. */
export function BlocksBar({ blocks }: { blocks: SessionBlock[] }) {
  return (
    <span aria-hidden className="flex h-1.5 w-full gap-px overflow-hidden rounded-sm">
      {blocks.filter((b) => b.duration > 0).map((b) => (
        <span key={b.id} style={{ flex: b.duration, background: blockMeta(b.type).color, opacity: isBlockEmpty(b) ? 0.3 : 1 }} />
      ))}
    </span>
  );
}
