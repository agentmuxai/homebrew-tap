#!/usr/bin/env node
// bump-decision.mjs: what the scheduled bump workflow (.github/workflows/bump.yml) does this run.
//
// It decides from four facts and runs nothing: the latest release's tag, the cask in this checkout, whether a branch
// named bump-X.Y.Z already exists, and whether a pull request from it is open.
//
// Usage:  node scripts/bump-decision.mjs <tag> <cask.rb> <branch-exists: yes|no> <open-pr: yes|no>
//             -> prints  action=none|bump|queue, version=X.Y.Z and reason=... (the lines go to $GITHUB_OUTPUT);
//                exit 1, naming the problem, when the run should fail instead of guess
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { caskVersion, compareVersions } from "./provenance.mjs";

/** The strict vX.Y.Z of a release tag; nothing else gets through (the value goes into a branch name and a file name). */
export function releaseVersion(tag) {
    const m = /^v(\d+\.\d+\.\d+)$/.exec(String(tag));
    if (!m) throw new Error(`the latest release's tag is not of the form vX.Y.Z: ${JSON.stringify(String(tag).slice(0, 40))}`);
    return m[1];
}

/**
 * { action: "none" | "bump" | "queue", version, reason }. Throws when a branch for the release exists with no open pull request
 * (a failed or abandoned attempt): a person decides what to do with it, and the stale check keeps the issue open meanwhile.
 */
export function decide({ tag, cask, branchExists, openPr }) {
    const version = releaseVersion(tag);
    const current = caskVersion(cask);
    if (compareVersions(current, version) >= 0) {
        return { action: "none", version, reason: `the cask is at ${current} and the latest release is ${version}: nothing to do` };
    }
    // "queue": nothing to render or open, but the open pull request is asked to merge itself again (it is a no-op when it already will), so a failed first ask heals on the next run.
    if (openPr) return { action: "queue", version, reason: `the pull request from bump-${version} is already open` };
    if (branchExists) {
        throw new Error(`the branch bump-${version} exists but has no open pull request: delete it, or open the pull request from it by hand`);
    }
    return { action: "bump", version, reason: `the cask is at ${current} and the latest release is ${version}` };
}

const yesNo = (v, name) => {
    if (v !== "yes" && v !== "no") throw new Error(`${name} must be yes or no`);
    return v === "yes";
};

function main(argv) {
    if (argv.length !== 4) throw new Error("usage: bump-decision.mjs <tag> <cask.rb> <branch-exists: yes|no> <open-pr: yes|no>");
    const [tag, caskFile, branch, pr] = argv;
    const d = decide({ tag, cask: readFileSync(caskFile, "utf8"), branchExists: yesNo(branch, "branch-exists"), openPr: yesNo(pr, "open-pr") });
    console.log(`action=${d.action}\nversion=${d.version}\nreason=${d.reason}`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    try {
        main(process.argv.slice(2));
    } catch (e) {
        console.error(`::error::${e.message}`);
        process.exitCode = 1;
    }
}
