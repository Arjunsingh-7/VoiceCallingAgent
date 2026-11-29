/**
 * Conditional questions and rule matching (pure). A question with conditions is asked only when every
 * condition holds for the answers given so far. The same operators are used by lead-scoring rules.
 */
import type { ConditionOperator, FieldDef } from "./types";
import { norm, parseNumber } from "./validate";

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** Does `actual` (a normalized answer) satisfy `operator value`? */
export function matches(actual: unknown, operator: ConditionOperator, expected: string | null): boolean {
  if (operator === "answered") return !isEmpty(actual);
  if (isEmpty(actual)) return operator === "not_equals";
  const exp = expected ?? "";
  if (operator === "gt" || operator === "lt") {
    const a = typeof actual === "number" ? actual : parseNumber(String(actual));
    const b = parseNumber(exp);
    if (a === null || b === null) return false;
    return operator === "gt" ? a > b : a < b;
  }
  const asText = (v: unknown) => (typeof v === "boolean" ? (v ? "yes" : "no") : norm(String(v)));
  const e = norm(exp);
  const boolExpected = /^(yes|true|haan|ha)$/.test(e) ? "yes" : /^(no|false|nahi|na)$/.test(e) ? "no" : e;
  if (operator === "contains") {
    return Array.isArray(actual) ? actual.some((x) => asText(x) === boolExpected || asText(x).includes(boolExpected)) : asText(actual).includes(boolExpected);
  }
  const equal = Array.isArray(actual) ? actual.length === 1 && asText(actual[0]) === boolExpected : asText(actual) === boolExpected;
  return operator === "equals" ? equal : !equal;
}

/** Should this question be asked, given the answers so far (by field key)? */
export function isFieldActive(field: Pick<FieldDef, "conditions">, answersByKey: Record<string, unknown>): boolean {
  return field.conditions.every((c) => matches(answersByKey[c.dependsOnKey], c.operator, c.value));
}

/** Human description of a condition, for prompts and the builder. */
export function describeCondition(c: FieldDef["conditions"][number], labelOf: (key: string) => string): string {
  const what = labelOf(c.dependsOnKey);
  switch (c.operator) {
    case "answered":
      return `only if "${what}" was answered`;
    case "equals":
      return `only if "${what}" is ${c.value}`;
    case "not_equals":
      return `only if "${what}" is not ${c.value}`;
    case "contains":
      return `only if "${what}" includes ${c.value}`;
    case "gt":
      return `only if "${what}" is more than ${c.value}`;
    case "lt":
      return `only if "${what}" is less than ${c.value}`;
  }
}
