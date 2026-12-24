import path from 'path';

/**
 * Build a runtime-only path relative to the project root (or a given base dir)
 * without triggering Next.js 16 Turbopack static asset tracing.
 *
 * Turbopack statically follows `path.join(process.cwd(), '.venv', 'bin', 'python')`
 * into `<DirAssetReference>` and panics when a venv symlink points outside the
 * project root (e.g. `/usr/bin/python3`).
 */
export function runtimePath(baseDir: string, ...segments: string[]): string {
  const parts = [baseDir, ...segments].filter(Boolean);
  return path.normalize(parts.join(path.sep));
}

export function runtimeProjectPath(...segments: string[]): string {
  const root = process.env.GLM_PROJECT_ROOT || process.cwd();
  return runtimePath(root, ...segments);
}
