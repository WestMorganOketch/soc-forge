const forbiddenSql = /\b(with|recursive|union|intersect|except|join|attach|detach|pragma|insert|update|delete|drop|create|alter|replace|vacuum|random)\b|--|\/\*|\*\/|[();]|\w+\s*\(/i;

export function validateLabQuery(input: string): string {
  const query = input.trim();
  if (
    query.length > 500
    || !/^select\b/i.test(query)
    || !/\bfrom\s+events\b/i.test(query)
    || forbiddenSql.test(query)
  ) {
    throw new Error("Use one simple read-only SELECT from events (maximum 500 characters).");
  }
  const limit = query.match(/\blimit\s+(\d+)\b/i);
  if (limit && Number(limit[1]) > 100) {
    throw new Error("A query may return at most 100 records.");
  }
  return limit ? query : `${query} LIMIT 100`;
}
