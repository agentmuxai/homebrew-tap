// Tests for .github/workflows/bump.yml: what starts it, and what it may do with the pull request it opens.
// Run:  node --test scripts/bump-workflow.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const wf = readFileSync(fileURLToPath(new URL("../.github/workflows/bump.yml", import.meta.url)), "utf8").replace(/\r\n/g, "\n");

test("it starts on its schedule, by hand, and when a release asks for it (the schedule is the backstop)", () => {
    assert.match(wf, /\non:\n {2}schedule:\n {4}- cron: /);
    assert.match(wf, /\n {2}workflow_dispatch:\n/);
    assert.match(wf, /\n {2}repository_dispatch:\n {4}types: \[release\]\n/);
    assert.doesNotMatch(wf, /\n {2}(pull_request|pull_request_target|push|issue_comment|workflow_run):/);
});

test("it can read the repository and ask the broker, and nothing else", () => {
    assert.match(wf, /\npermissions:\n {2}contents: read\n {2}id-token: write[^\n]*\n\n/);
    assert.equal((wf.match(/: write/g) ?? []).length, 1);
});

// The cask must not move before the release has passed its upgrade tests, which run after it is published.
test("it opens the pull request as a draft and never asks for a merge, so nothing merges it before the release owner does", () => {
    assert.match(wf, /gh pr create --draft --repo "\$GITHUB_REPOSITORY"/);
    assert.equal((wf.match(/gh pr create/g) ?? []).length, 1);
    assert.doesNotMatch(wf, /gh pr (merge|ready|review)|--auto|--admin|--approve/);
    assert.doesNotMatch(wf, /enablePullRequestAutoMerge|markPullRequestReadyForReview/);
    assert.doesNotMatch(wf, /pulls\/[^\n]*\/(merge|reviews)/);
});

test("the broker's token is asked for only for a bump, after everything that reads the release's files", () => {
    const grant = wf.indexOf("entry: ci-tap-bump");
    const render = wf.indexOf("scripts/bump.sh");
    assert.ok(render > 0 && grant > render);
    const grantStep = wf.slice(wf.lastIndexOf("- name:", grant), grant);
    assert.ok(grantStep.includes("if: steps.decide.outputs.action == 'bump'"));
    const call = wf.indexOf("gh pr create");
    assert.ok(call > grant);
    const step = wf.slice(wf.lastIndexOf("- name:", call), call);
    assert.ok(step.includes("GH_TOKEN: ${{ steps.token.outputs.token }}"));
});
