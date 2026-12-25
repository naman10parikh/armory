// `armory install <name>` carries no type, and a name can repeat across types (langfuse is a skill and an
// observability platform). The CLI then takes the row with the most stars, the first in catalog order on a tie
// (cli/src/install.ts resolveComponent). This is the same rule, so the site offers the command only on that row.

/** The rows `armory install <name>` takes, one per name. */
export function installRows<T extends { name?: string; stars?: number | null }>(components: readonly T[]): Set<T> {
  const taken = new Map<string, T>();
  for (const c of components) {
    if (!c.name) continue;
    const held = taken.get(c.name);
    if (!held || (c.stars ?? 0) > (held.stars ?? 0)) taken.set(c.name, c);
  }
  return new Set(taken.values());
}
