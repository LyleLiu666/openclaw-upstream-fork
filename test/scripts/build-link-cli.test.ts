import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = path.join(process.cwd(), "scripts", "build-link-cli.sh");
const BASH_BIN = process.platform === "win32" ? "bash" : "/bin/bash";
const BASE_PATH = process.env.PATH ?? "/usr/bin:/bin";
const BASE_LANG = process.env.LANG ?? "C";

let fixtureRoot = "";
let fixtureRepo = "";

async function createFixtureRepo(root: string): Promise<string> {
  const repoDir = path.join(root, "repo");
  await mkdir(path.join(repoDir, "dist"), { recursive: true });
  await writeFile(path.join(repoDir, "package.json"), '{\n  "name": "openclaw"\n}\n', "utf8");
  await writeFile(path.join(repoDir, "openclaw.mjs"), "export {};\n", "utf8");
  await writeFile(
    path.join(repoDir, "dist", "entry.js"),
    ["if (process.argv.includes('--version')) {", "  console.log('0.0.0-test');", "}", ""].join(
      "\n",
    ),
    "utf8",
  );
  return repoDir;
}

function runScript(homeDir: string, args: string[], envOverrides?: Record<string, string>): string {
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: BASE_PATH,
    LANG: BASE_LANG,
    ...envOverrides,
  };
  const bashArgs =
    process.platform === "win32" ? [SCRIPT, ...args] : ["--noprofile", "--norc", SCRIPT, ...args];
  return execFileSync(BASH_BIN, bashArgs, {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runScriptResult(
  homeDir: string,
  args: string[],
  envOverrides?: Record<string, string>,
): ReturnType<typeof spawnSync> {
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: BASE_PATH,
    LANG: BASE_LANG,
    ...envOverrides,
  };
  const bashArgs =
    process.platform === "win32" ? [SCRIPT, ...args] : ["--noprofile", "--norc", SCRIPT, ...args];
  return spawnSync(BASH_BIN, bashArgs, {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("scripts/build-link-cli.sh", () => {
  beforeAll(async () => {
    fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "openclaw-build-link-cli-"));
    fixtureRepo = await createFixtureRepo(fixtureRoot);
  });

  afterAll(async () => {
    if (!fixtureRoot) {
      return;
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  it("creates ~/.local/bin/openclaw wrapper and persists PATH hint", async () => {
    const home = path.join(fixtureRoot, "home-a");
    await mkdir(home, { recursive: true });
    await writeFile(path.join(home, ".zshrc"), "# test\n", "utf8");

    runScript(home, [
      "--repo-dir",
      fixtureRepo,
      "--skip-install",
      "--skip-ui-build",
      "--skip-build",
    ]);

    const wrapper = path.join(home, ".local", "bin", "openclaw");
    expect(existsSync(wrapper)).toBe(true);

    const content = await readFile(wrapper, "utf8");
    expect(content).toContain("dist/entry.js");

    const zshrc = await readFile(path.join(home, ".zshrc"), "utf8");
    expect(zshrc).toContain('export PATH="$HOME/.local/bin:$PATH"');
  });

  it("skips rc updates when --no-path-persist is set", async () => {
    const home = path.join(fixtureRoot, "home-b");
    await mkdir(home, { recursive: true });
    await writeFile(path.join(home, ".bashrc"), "# test\n", "utf8");

    runScript(home, [
      "--repo-dir",
      fixtureRepo,
      "--skip-install",
      "--skip-ui-build",
      "--skip-build",
      "--no-path-persist",
    ]);

    const bashrc = await readFile(path.join(home, ".bashrc"), "utf8");
    expect(bashrc).toBe("# test\n");
  });

  it("creates missing rc file and persists custom link dir PATH", async () => {
    const home = path.join(fixtureRoot, "home-c");
    const linkDir = path.join(home, "bin-custom");
    await mkdir(home, { recursive: true });

    runScript(
      home,
      [
        "--repo-dir",
        fixtureRepo,
        "--link-dir",
        linkDir,
        "--skip-install",
        "--skip-ui-build",
        "--skip-build",
      ],
      { SHELL: "/bin/zsh" },
    );

    const wrapper = path.join(linkDir, "openclaw");
    expect(existsSync(wrapper)).toBe(true);

    const zshrcPath = path.join(home, ".zshrc");
    expect(existsSync(zshrcPath)).toBe(true);
    const zshrc = await readFile(zshrcPath, "utf8");
    expect(zshrc).toContain(`export PATH="${linkDir}:$PATH"`);
  });

  it("fails on unsupported operating systems", async () => {
    const home = path.join(fixtureRoot, "home-d");
    const fakeBin = path.join(fixtureRoot, "fake-bin");
    await mkdir(home, { recursive: true });
    await mkdir(fakeBin, { recursive: true });
    await writeFile(
      path.join(fakeBin, "uname"),
      "#!/usr/bin/env bash\necho MINGW64_NT-10.0\n",
      "utf8",
    );
    execFileSync("/bin/chmod", ["+x", path.join(fakeBin, "uname")]);

    const result = runScriptResult(
      home,
      ["--repo-dir", fixtureRepo, "--skip-install", "--skip-ui-build", "--skip-build"],
      { PATH: `${fakeBin}:${BASE_PATH}` },
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("supports macOS and Linux only");
  });

  it("defaults to .bashrc when shell is unknown on linux", async () => {
    const home = path.join(fixtureRoot, "home-e");
    const fakeBin = path.join(fixtureRoot, "fake-bin-linux");
    await mkdir(home, { recursive: true });
    await mkdir(fakeBin, { recursive: true });
    await writeFile(path.join(fakeBin, "uname"), "#!/usr/bin/env bash\necho Linux\n", "utf8");
    execFileSync("/bin/chmod", ["+x", path.join(fakeBin, "uname")]);

    runScript(
      home,
      ["--repo-dir", fixtureRepo, "--skip-install", "--skip-ui-build", "--skip-build"],
      { SHELL: "/bin/sh", PATH: `${fakeBin}:${BASE_PATH}` },
    );

    const bashrcPath = path.join(home, ".bashrc");
    expect(existsSync(bashrcPath)).toBe(true);
    const bashrc = await readFile(bashrcPath, "utf8");
    expect(bashrc).toContain('export PATH="$HOME/.local/bin:$PATH"');
  });
});
