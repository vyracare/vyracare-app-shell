/** Descriptor produced by Native Federation's Module Federation bridge. */
export interface SharedDescriptor {
  version: string;
  scope?: string;
  get: () => Promise<() => unknown>;
  shareConfig?: { singleton?: boolean; requiredVersion: string; strictVersion?: boolean };
}

export const REQUIRED_SHARED = [
  '@angular/core', '@angular/common', '@angular/common/http', '@angular/router',
  '@angular/forms', 'rxjs', '@vyracare/design-system'
] as const;

/** Load the actual global modules before announcing them as loaded to Webpack. */
export async function prepareShared<T extends SharedDescriptor>(
  shared: Record<string, T[]>,
  required: readonly string[] = REQUIRED_SHARED
): Promise<Record<string, T[]>> {
  const prepared = { ...shared };
  for (const name of required) {
    const entries = shared[name];
    const globalEntries = entries?.filter(entry => !entry.scope) ?? [];
    if (globalEntries.length !== 1 || globalEntries[0].shareConfig?.singleton !== true) {
      throw new Error(`Expected exactly one global singleton for ${name}`);
    }
    const selected = globalEntries[0];
    const factory = await selected.get();
    const module = factory();
    if (module == null) throw new Error(`Failed to load shared module ${name}`);
    prepared[name] = entries.map(entry => entry === selected
      ? { ...entry, lib: () => module, loaded: true }
      : entry);
  }
  return prepared;
}
