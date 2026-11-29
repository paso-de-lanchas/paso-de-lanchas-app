export type ClassValue = string | number | boolean | null | undefined | ClassValue[];

function flattenClassNames(input: ClassValue, result: string[]): void {
  if (!input) return;
  if (Array.isArray(input)) {
    for (const item of input) {
      flattenClassNames(item, result);
    }
    return;
  }
  if (typeof input === "string" || typeof input === "number") {
    const trimmed = String(input).trim();
    if (trimmed) result.push(trimmed);
  }
}

export function cn(...inputs: ClassValue[]): string {
  const classes: string[] = [];
  for (const input of inputs) {
    flattenClassNames(input, classes);
  }
  return classes.join(" ");
}
