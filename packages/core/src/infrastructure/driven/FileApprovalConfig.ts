import { readFileSync, writeFileSync } from 'node:fs';

import type { ApprovalConfigPort } from '../../application/ports/adapters/ApprovalConfigPort';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClass,
  type OperationClassMap,
} from '../../domain/OperationClassMap';

type ApprovalConfigFile = {
  readonly operationClasses?: unknown;
};

export class FileApprovalConfig implements ApprovalConfigPort {
  private static readonly knownOperationClasses = new Set<string>(['free', 'gated', 'humanAlways']);

  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async getOperationClasses(): Promise<OperationClassMap> {
    const fromFile = this.#read()?.operationClasses;
    if (!this.#isRecord(fromFile)) {
      return { ...DEFAULT_OPERATION_CLASS_MAP };
    }
    const overrides: Record<string, OperationClass> = {};
    for (const [operationId, operationClass] of Object.entries(fromFile)) {
      if (
        typeof operationClass === 'string' &&
        FileApprovalConfig.knownOperationClasses.has(operationClass)
      ) {
        overrides[operationId] = operationClass as OperationClass;
      }
    }
    return { ...DEFAULT_OPERATION_CLASS_MAP, ...overrides };
  }

  async saveOperationClasses(map: OperationClassMap): Promise<void> {
    const file: ApprovalConfigFile = { operationClasses: map };
    writeFileSync(this.#path, `${JSON.stringify(file, null, 2)}\n`);
  }

  #read(): ApprovalConfigFile | undefined {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.#path, 'utf8'));
      return this.#isRecord(parsed) ? (parsed as ApprovalConfigFile) : undefined;
    } catch {
      return undefined;
    }
  }

  #isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
