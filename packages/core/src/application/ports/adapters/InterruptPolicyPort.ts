import type { InterruptPolicy } from '../../../domain/InterruptPolicy';

/** The interrupt boundary: which critical facts may cancel runs, and which runs they may cancel. */
export interface InterruptPolicyPort {
  getPolicy(): Promise<InterruptPolicy>;
}
