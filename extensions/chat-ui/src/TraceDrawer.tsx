import { buildTraceTree, Drawer, TraceWaterfall } from '@anvil/ui';
import type { FactDto } from '@anvil/sdk';

const noop = (): void => {};

/** One exchange's trace as a waterfall, in the drawer over the chat. */
export function TraceDrawer({
  facts,
  isOpen,
  onClose,
}: {
  facts: readonly FactDto[];
  isOpen: boolean;
  onClose: () => void;
}) {
  return (
    <Drawer open={isOpen} onClose={onClose} title="Trace">
      <div className="cv-trace">
        <TraceWaterfall nodes={buildTraceTree(facts)} onSelect={noop} />
      </div>
    </Drawer>
  );
}
