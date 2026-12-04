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

test("it turns on auto-merge for the pull request it opened, right after opening it, and for one that is already open, and nothing else decides a merge", () => {
    const create = wf.indexOf('gh pr create --repo "$GITHUB_REPOSITORY"');
    const first = wf.indexOf('gh pr merge --repo "$GITHUB_REPOSITORY" --auto --squash "$branch"');
    const again = wf.indexOf('gh pr merge --repo "$GITHUB_REPOSITORY" --auto --squash "bump-$VER"');
    assert.ok(create > 0, "the step that opens the pull request");
    assert.ok(first > create, "auto-merge is asked for after the pull request exists");
    assert.ok(again > first, "and again, for an open pull request, when this run opened none");
    // two merge commands, both auto-merge only and squash (the method this repository's history uses): never an immediate merge, an administrator's merge, or an approval
    assert.equal((wf.match(/gh pr merge/g) ?? []).length, 2);
    for (const line of wf.split("\n").filter((l) => l.includes("gh pr merge"))) assert.match(line, /--auto --squash/);
    assert.doesNotMatch(wf, /--admin|--approve|gh pr review/);
    assert.doesNotMatch(wf, /enablePullRequestAutoMerge/);
    assert.doesNotMatch(wf, /pulls\/[^\n]*\/(merge|reviews)/);
});

test("the merge is asked for with the broker's token, in a step that runs only for a bump or for an open pull request, after everything that reads the release's files", () => {
    const grant = wf.indexOf("entry: ci-tap-bump");
    const render = wf.indexOf("scripts/bump.sh");
    assert.ok(render > 0 && grant > render);
    const grantStep = wf.slice(wf.lastIndexOf("- name:", grant), grant);
    assert.ok(grantStep.includes(`if: contains(fromJSON('["bump","queue"]'), steps.decide.outputs.action)`));
    for (const call of [wf.indexOf("gh pr merge"), wf.lastIndexOf("gh pr merge")]) {
        assert.ok(call > grant);
        const step = wf.slice(wf.lastIndexOf("- name:", call), call);
        assert.match(step, /if: steps\.decide\.outputs\.action == '(bump|queue)'/);
        assert.ok(step.includes("GH_TOKEN: ${{ steps.token.outputs.token }}"));
    }
});
