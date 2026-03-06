import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeEnv } from "../runtime.js";

const mocks = vi.hoisted(() => ({
  loadValidConfigOrThrow: vi.fn(),
  updateConfig: vi.fn(),
  resolveDefaultAgentId: vi.fn(),
  resolveAgentDir: vi.fn(),
  resolveAgentWorkspaceDir: vi.fn(),
  resolveDefaultAgentWorkspaceDir: vi.fn(),
  resolvePluginProviders: vi.fn(),
  createClackPrompter: vi.fn(),
  loginOpenAICodexOAuth: vi.fn(),
  upsertAuthProfile: vi.fn(),
  logConfigUpdated: vi.fn(),
  isRemoteEnvironment: vi.fn(),
}));

vi.mock("./models/shared.js", () => ({
  loadValidConfigOrThrow: mocks.loadValidConfigOrThrow,
  updateConfig: mocks.updateConfig,
}));

vi.mock("../agents/agent-scope.js", () => ({
  resolveDefaultAgentId: mocks.resolveDefaultAgentId,
  resolveAgentDir: mocks.resolveAgentDir,
  resolveAgentWorkspaceDir: mocks.resolveAgentWorkspaceDir,
}));

vi.mock("../agents/workspace.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../agents/workspace.js")>();
  return {
    ...actual,
    resolveDefaultAgentWorkspaceDir: mocks.resolveDefaultAgentWorkspaceDir,
  };
});

vi.mock("../plugins/providers.js", () => ({
  resolvePluginProviders: mocks.resolvePluginProviders,
}));

vi.mock("../wizard/clack-prompter.js", () => ({
  createClackPrompter: mocks.createClackPrompter,
}));

vi.mock("./openai-codex-oauth.js", () => ({
  loginOpenAICodexOAuth: mocks.loginOpenAICodexOAuth,
}));

vi.mock("../agents/auth-profiles.js", () => ({
  upsertAuthProfile: mocks.upsertAuthProfile,
}));

vi.mock("../config/logging.js", () => ({
  logConfigUpdated: mocks.logConfigUpdated,
}));

vi.mock("./oauth-env.js", () => ({
  isRemoteEnvironment: mocks.isRemoteEnvironment,
}));

import { modelsAuthLoginCommand } from "./models.js";

function createRuntime(): RuntimeEnv {
  return {
    log: vi.fn(),
    error: vi.fn(),
    exit: vi.fn((code: number) => {
      throw new Error(`exit:${code}`);
    }),
  };
}

describe("modelsAuthLoginCommand", () => {
  let originalIsTTY: boolean | undefined;

  beforeEach(() => {
    originalIsTTY = process.stdin.isTTY;
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: true,
    });

    mocks.loadValidConfigOrThrow.mockResolvedValue({});
    mocks.updateConfig.mockImplementation(async (mutator: (cfg: object) => object) => mutator({}));
    mocks.resolveDefaultAgentId.mockReturnValue("default");
    mocks.resolveAgentDir.mockReturnValue("/tmp/openclaw-agent");
    mocks.resolveAgentWorkspaceDir.mockReturnValue(undefined);
    mocks.resolveDefaultAgentWorkspaceDir.mockReturnValue("/tmp/openclaw-workspace");
    mocks.resolvePluginProviders.mockReturnValue([]);
    mocks.createClackPrompter.mockReturnValue({
      select: vi.fn(),
      note: vi.fn(async () => {}),
    });
    mocks.loginOpenAICodexOAuth.mockResolvedValue({
      access: "access-token",
      refresh: "refresh-token",
      expires: Date.now() + 60_000,
      email: "user@example.com",
    });
    mocks.isRemoteEnvironment.mockReturnValue(false);
  });

  afterEach(() => {
    Object.defineProperty(process.stdin, "isTTY", {
      configurable: true,
      value: originalIsTTY,
    });
    vi.clearAllMocks();
  });

  it("uses built-in openai-codex auth without requiring provider plugins", async () => {
    const runtime = createRuntime();

    await expect(
      modelsAuthLoginCommand(
        {
          provider: "openai-codex",
          method: "oauth",
          setDefault: true,
        },
        runtime,
      ),
    ).resolves.toBeUndefined();

    expect(mocks.resolvePluginProviders).not.toHaveBeenCalled();
    expect(mocks.loginOpenAICodexOAuth).toHaveBeenCalledOnce();
    expect(mocks.upsertAuthProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: "openai-codex:user@example.com",
        agentDir: "/tmp/openclaw-agent",
        credential: expect.objectContaining({
          type: "oauth",
          provider: "openai-codex",
          email: "user@example.com",
          access: "access-token",
          refresh: "refresh-token",
        }),
      }),
    );
    expect(mocks.updateConfig).toHaveBeenCalledOnce();
    expect(mocks.logConfigUpdated).toHaveBeenCalledWith(runtime);
    expect(runtime.log).toHaveBeenCalledWith(
      "Auth profile: openai-codex:user@example.com (openai-codex/oauth)",
    );
    expect(runtime.log).toHaveBeenCalledWith("Default model set to openai-codex/gpt-5.3-codex");
  });

  it("does not rewrite config or log success when openai-codex auth is canceled", async () => {
    mocks.loginOpenAICodexOAuth.mockResolvedValueOnce(null);
    const runtime = createRuntime();

    await expect(
      modelsAuthLoginCommand(
        {
          provider: "openai-codex",
          method: "oauth",
          setDefault: true,
        },
        runtime,
      ),
    ).resolves.toBeUndefined();

    expect(mocks.resolvePluginProviders).not.toHaveBeenCalled();
    expect(mocks.loginOpenAICodexOAuth).toHaveBeenCalledOnce();
    expect(mocks.upsertAuthProfile).not.toHaveBeenCalled();
    expect(mocks.updateConfig).not.toHaveBeenCalled();
    expect(mocks.logConfigUpdated).not.toHaveBeenCalled();
    expect(runtime.log).not.toHaveBeenCalled();
  });
});
