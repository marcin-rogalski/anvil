import type {
  CancelRunInput,
  CancelRunPort,
  CancelRunResult,
} from '../ports/usecases/CancelRunPort';
import type { RunRegistry } from '../services/RunRegistry';

export class CancelRunUsecase implements CancelRunPort {
  readonly #runs: RunRegistry;

  constructor(deps: { runs: RunRegistry }) {
    this.#runs = deps.runs;
  }

  async cancelRun(input: CancelRunInput): Promise<CancelRunResult> {
    const controller = this.#runs.find(input.runId);
    if (!controller) {
      return { status: 'rejected', reason: 'unknownRun' };
    }
    // The engine watches the signal at its next node boundary and closes the run; the
    // cancelled fact is its to emit, not this usecase's.
    controller.abort(input.reason);
    return { status: 'cancelled' };
  }
}
