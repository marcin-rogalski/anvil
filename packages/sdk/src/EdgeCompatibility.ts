/**
 * The one definition of "this edge can carry that value": a JSON Schema comparison the
 * designer runs when a connection is attempted and the engine runs on every save and run,
 * so a design-time refusal and a runtime failure cannot drift apart.
 */

/** The structural subset of JSON Schema this comparison reads — exactly what
 * `z.toJSONSchema` emits. A schema outside the subset accepts anything. */
export interface JsonSchemaFragment {
  readonly type?: string | readonly string[] | undefined;
  readonly properties?: Record<string, JsonSchemaFragment> | undefined;
  readonly required?: readonly string[] | undefined;
  readonly additionalProperties?: boolean | JsonSchemaFragment | undefined;
  readonly anyOf?: readonly JsonSchemaFragment[] | undefined;
}

/** One edge's type contract: what the producing side can deliver and what the consuming
 * side expects under the named field. A fragment left `undefined` (a binding resolves at
 * runtime) proves nothing, and the comparison passes. */
export interface EdgeTypeContract {
  readonly produced: JsonSchemaFragment | undefined;
  readonly producedField: string | undefined;
  readonly consumed: JsonSchemaFragment | undefined;
  readonly consumedField: string;
  readonly fromLabel: string;
  readonly toLabel: string;
}

/** The first reason this edge cannot carry its value, or undefined when it can. Failures
 * are proven, never guessed: an unknown or open shape passes and the gate stays the
 * runtime authority. */
export function findEdgeTypeProblem(contract: EdgeTypeContract): string | undefined {
  const { produced, producedField, consumed, consumedField, fromLabel, toLabel } = contract;
  if (produced === undefined || consumed === undefined) {
    return undefined;
  }
  let value: JsonSchemaFragment = produced;
  if (producedField !== undefined) {
    const field = produced.properties?.[producedField];
    if (field === undefined) {
      if (isOpenShape(produced)) {
        return undefined;
      }
      return `${fromLabel} produces no field "${producedField}"`;
    }
    value = field;
  }
  if (consumed.properties !== undefined) {
    const expected = consumed.properties[consumedField];
    if (expected === undefined) {
      return isOpenShape(consumed) ? undefined : `${toLabel} declares no input "${consumedField}"`;
    }
    return compareValues(value, expected, fromLabel, toLabel, consumedField);
  }
  if (acceptsAnything(consumed)) {
    return undefined;
  }
  return `${toLabel} takes no named inputs`;
}

// The value behind the edge, checked against the schema the consuming field declares.
function compareValues(
  value: JsonSchemaFragment,
  expected: JsonSchemaFragment,
  fromLabel: string,
  toLabel: string,
  fieldName: string,
): string | undefined {
  if (acceptsAnything(value) || acceptsAnything(expected)) {
    return undefined;
  }
  if (expected.anyOf !== undefined) {
    const matched = expected.anyOf.some(
      (branch) => compareValues(value, branch, fromLabel, toLabel, fieldName) === undefined,
    );
    return matched ? undefined : `the value fits none of ${toLabel}'s accepted shapes`;
  }
  if (value.anyOf !== undefined) {
    const allMatch = value.anyOf.every(
      (branch) => compareValues(branch, expected, fromLabel, toLabel, fieldName) === undefined,
    );
    return allMatch ? undefined : `the value fits several shapes and not all are accepted`;
  }
  if (!typeMatches(typeOf(value), typeOf(expected))) {
    return `${fromLabel} delivers ${describeType(typeOf(value))}, but ${toLabel}'s "${fieldName}" is ${describeType(typeOf(expected))}`;
  }
  if (typeOf(expected) === 'object' && expected.required !== undefined) {
    for (const key of expected.required) {
      const producedFieldSchema = value.properties?.[key];
      if (producedFieldSchema === undefined) {
        if (value.properties === undefined || isOpenShape(value)) {
          continue;
        }
        return `${fromLabel} does not carry required field "${key}"`;
      }
      const nested = compareValues(
        producedFieldSchema,
        expected.properties?.[key] ?? {},
        fromLabel,
        toLabel,
        key,
      );
      if (nested !== undefined) {
        return nested;
      }
    }
  }
  return undefined;
}

// An open shape (a record, an unknown-typed value) carries fields no schema can name.
function isOpenShape(schema: JsonSchemaFragment): boolean {
  return schema.additionalProperties === true || typeof schema.additionalProperties === 'object';
}

function acceptsAnything(schema: JsonSchemaFragment): boolean {
  return (
    schema.type === undefined &&
    schema.properties === undefined &&
    schema.anyOf === undefined &&
    schema.additionalProperties === undefined
  );
}

// An integer is a number; nothing else widens. A missing side accepts anything, and a
// union on either side is checked against every / some of its members.
function typeMatches(
  produced: string | readonly string[] | undefined,
  expected: string | readonly string[] | undefined,
): boolean {
  if (produced === undefined || expected === undefined) {
    return true;
  }
  const producedTypes = Array.isArray(produced) ? produced : [produced];
  const expectedTypes = Array.isArray(expected) ? expected : [expected];
  return producedTypes.every((producedType) =>
    expectedTypes.some(
      (expectedType) =>
        producedType === expectedType || (producedType === 'integer' && expectedType === 'number'),
    ),
  );
}

function typeOf(schema: JsonSchemaFragment): string | readonly string[] | undefined {
  return schema.type;
}

function describeType(type: string | readonly string[] | undefined): string {
  if (type === undefined) {
    return 'any value';
  }
  return typeof type === 'string' ? type : type.join(' | ');
}
