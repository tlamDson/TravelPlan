import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/**
 * [Guard] Every `cache-dependency-path` in a workflow must name a file that
 * exists. The Monthly City Budget ETL Pipeline failed on main because
 * actions/setup-node pointed at `./backend/package-lock.json`, which does not
 * exist in this npm-workspaces monorepo (only the root lockfile does):
 * "Some specified paths were not resolved, unable to cache dependencies."
 */

const REPO_ROOT = path.join(__dirname, "../../..");
const WORKFLOWS_DIR = path.join(REPO_ROOT, ".github/workflows");

/** Returns the paths listed under each `cache-dependency-path:` key. */
function cacheDependencyPaths(yaml: string): string[] {
  const lines = yaml.split(/\r?\n/);
  const paths: string[] = [];
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*)cache-dependency-path:\s*(.*)$/);
    if (!m) return;
    const value = m[2].trim();
    if (value !== "|" && value !== ">") {
      paths.push(value.replace(/^["']|["']$/g, ""));
      return;
    }
    const keyIndent = m[1].length;
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      if (next.trim() === "") break;
      if (next.match(/^\s*/)![0].length <= keyIndent) break;
      paths.push(next.trim());
    }
  });
  return paths;
}

const workflows = fs
  .readdirSync(WORKFLOWS_DIR)
  .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));

describe("cacheDependencyPaths", () => {
  it("reads a quoted single-line value", () => {
    expect(
      cacheDependencyPaths('    cache-dependency-path: "./a/b.json"\n'),
    ).toEqual(["./a/b.json"]);
  });

  it("reads every line of a block value and stops at the block's end", () => {
    const yaml = [
      "        with:",
      "          cache-dependency-path: |",
      "            a/pyproject.toml",
      "            b/pyproject.toml",
      "      - name: next",
    ].join("\n");
    expect(cacheDependencyPaths(yaml)).toEqual([
      "a/pyproject.toml",
      "b/pyproject.toml",
    ]);
  });
});

describe.each(workflows)("%s", (file) => {
  const yaml = fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8");

  it("only caches on dependency files that exist in the repo", () => {
    const missing = cacheDependencyPaths(yaml).filter(
      (p) => !fs.existsSync(path.join(REPO_ROOT, p)),
    );
    expect(missing).toEqual([]);
  });
});

describe("data-pipeline.yml", () => {
  it("caches npm on the root lockfile of the workspace", () => {
    const yaml = fs.readFileSync(
      path.join(WORKFLOWS_DIR, "data-pipeline.yml"),
      "utf8",
    );
    expect(cacheDependencyPaths(yaml)).toEqual(["package-lock.json"]);
  });
});
