import type { Trigger } from '@anvil/sdk';
import { TriggerEditor } from '../TriggerEditor';
import { triggerSummary } from '../triggerEditing';

export function TriggerInspector({
  trigger,
  onChange,
}: {
  trigger: Trigger;
  onChange: (trigger: Trigger) => void;
}) {
  return (
    <div className="dl-inspector">
      <div className="dl-inspector-head">
        <h3 className="dl-inspector-title">Trigger</h3>
        <span className="designer-mono">{triggerSummary(trigger)}</span>
      </div>
      <TriggerEditor trigger={trigger} onChange={onChange} />
    </div>
  );
}
