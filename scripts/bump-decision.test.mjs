// Tests for scripts/bump-decision.mjs.  Run:  node --test scripts/bump-decision.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decide, releaseVersion } from "./bump-decision.mjs";

const SCRIPT = fileURLToPath(new URL("./bump-decision.mjs", import.meta.url));
const cask = (v) => `cask "agentmux" do\n  version "${v}"\n  sha256 "${"a".repeat(64)}"\nend\n`;
const run = (over = {}) => decide({ tag: "v0.60.49", cask: cask("0.60.48"), branchExists: false, openPr: false, ...over });

test("a release newer than the cask, with no branch and no pull request, is bumped", () => {
    const d = run();
    assert.equal(d.action, "bump");
    assert.equal(d.version, "0.60.49");
});

test("a cask that is at the latest release, or newer, is left alone", () => {
    assert.equal(run({ cask: cask("0.60.49") }).action, "none");
    assert.equal(run({ cask: cask("0.60.50") }).action, "none");
    // The comparison is numeric, not text: 0.60.9 is older than 0.60.10.
    assert.equal(run({ tag: "v0.60.10", cask: cask("0.60.9") }).action, "bump");
    assert.equal(run({ tag: "v0.60.9", cask: cask("0.60.10") }).action, "none");
});

test("a pull request already open for the release is not opened again, but is asked to merge itself again, even though the cask is behind", () => {
    const d = run({ openPr: true, branchExists: true });
    assert.equal(d.action, "queue");
    assert.match(d.reason, /already open/);
});

test("a branch for the release with no open pull request fails the run, and does not guess", () => {
    assert.throws(() => run({ branchExists: true }), /bump-0\.60\.49 exists but has no open pull request/);
});

test("only a strict vX.Y.Z tag is a release: anything else fails before it reaches a branch name", () => {
    assert.equal(releaseVersion("v1.2.3"), "1.2.3");
    for (const bad of ["1.2.3", "v1.2", "v1.2.3-rc1", "v1.2.3.4", "v1.2.3\n", "v1.2.3; rm -rf /", "v1.2.3/../x", "", "latest", "vx.y.z", undefined]) {
        assert.throws(() => releaseVersion(bad), /not of the form vX\.Y\.Z/, JSON.stringify(bad));
    }
    assert.throws(() => run({ tag: "v0.60.49-rc1" }), /not of the form/);
});

test("a cask with no version line fails, never a bump", () => {
    assert.throws(() => run({ cask: 'cask "agentmux" do\nend\n' }), /no version line/);
});

test("the command prints the three lines the workflow reads, and exits 1 with an annotation when it fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "bump-decision-"));
    const file = join(dir, "agentmux.rb");
    writeFileSync(file, cask("0.60.48"));
    const ok = spawnSync(process.execPath, [SCRIPT, "v0.60.49", file, "no", "no"], { encoding: "utf8" });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(ok.stdout, "action=bump\nversion=0.60.49\nreason=the cask is at 0.60.48 and the latest release is 0.60.49\n");
    const stuck = spawnSync(process.execPath, [SCRIPT, "v0.60.49", file, "yes", "no"], { encoding: "utf8" });
    assert.equal(stuck.status, 1);
    assert.match(stuck.stderr, /^::error::the branch bump-0\.60\.49 exists/);
    const usage = spawnSync(process.execPath, [SCRIPT, "v0.60.49", file, "maybe", "no"], { encoding: "utf8" });
    assert.equal(usage.status, 1);
    assert.match(usage.stderr, /branch-exists must be yes or no/);
    const bad = spawnSync(process.execPath, [SCRIPT, "v0.60.49"], { encoding: "utf8" });
    assert.equal(bad.status, 1);
});
