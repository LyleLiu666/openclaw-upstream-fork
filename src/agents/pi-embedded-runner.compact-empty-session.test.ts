import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AgentMessage } from "@mariozechner/pi-agent-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  castAgentMessage,
  makeAgentAssistantMessage,
  makeAgentToolResultMessage,
  makeAgentUserMessage,
} from "./test-helpers/agent-message-fixtures.js";

const mockState = vi.hoisted(() => ({
  messages: [] as AgentMessage[],
  compactMock: vi.fn(),
  compactWithSafetyTimeoutMock: vi.fn(),
  releaseLockMock: vi.fn(async () => {}),
  setRuntimeApiKeyMock: vi.fn(),
  disposeMock: vi.fn(),
  sessionManagerOpenMock: vi.fn(),
}));

vi.mock("@mariozechner/pi-coding-agent", () => ({
  createAgentSession: vi.fn(async () => ({
    session: {
      get messages() {
        return mockState.messages;
      },
      agent: {
        replaceMessages(messages: AgentMessage[]) {
          mockState.messages = [...messages];
        },
      },
      compact: (...args: unknown[]) => mockState.compactMock(...args),
      dispose: () => mockState.disposeMock(),
    },
  })),
  DefaultResourceLoader: class {
    async reload() {}
  },
  estimateTokens: vi.fn(() => 1),
  SessionManager: {
    open: (sessionFile: string) => {
      mockState.sessionManagerOpenMock(sessionFile);
      return {};
    },
  },
}));

vi.mock("./models-config.js", () => ({
  ensureOpenClawModelsJson: vi.fn(async () => ({ wrote: false })),
}));

vi.mock("./model-auth.js", () => ({
  getApiKeyForModel: vi.fn(async () => ({ apiKey: "sk-test", mode: "api_key" })),
  resolveModelAuthMode: vi.fn(() => "api_key"),
}));

vi.mock("./pi-embedded-runner/model.js", () => ({
  buildModelAliasLines: vi.fn(() => []),
  resolveModel: vi.fn(() => ({
    model: {
      provider: "openai",
      api: "openai-responses",
      contextWindow: 128_000,
    },
    authStorage: {
      setRuntimeApiKey: (...args: unknown[]) => mockState.setRuntimeApiKeyMock(...args),
    },
    modelRegistry: {},
  })),
}));

vi.mock("./sandbox.js", () => ({
  resolveSandboxContext: vi.fn(async () => undefined),
}));

vi.mock("./pi-embedded-helpers.js", () => ({
  ensureSessionHeader: vi.fn(async () => {}),
  validateAnthropicTurns: vi.fn((messages: AgentMessage[]) => messages),
  validateGeminiTurns: vi.fn((messages: AgentMessage[]) => messages),
}));

vi.mock("./skills.js", () => ({
  applySkillEnvOverrides: vi.fn(() => () => {}),
  applySkillEnvOverridesFromSnapshot: vi.fn(() => () => {}),
  loadWorkspaceSkillEntries: vi.fn(() => []),
  resolveSkillsPromptForRun: vi.fn(() => ""),
}));

vi.mock("./bootstrap-files.js", () => ({
  makeBootstrapWarn: vi.fn(() => () => {}),
  resolveBootstrapContextForRun: vi.fn(async () => ({ contextFiles: [] })),
}));

vi.mock("./pi-tools.js", () => ({
  createOpenClawCodingTools: vi.fn(() => []),
}));

vi.mock("./pi-project-settings.js", () => ({
  createPreparedEmbeddedPiSettingsManager: vi.fn(() => ({})),
}));

vi.mock("./pi-embedded-runner/google.js", () => ({
  logToolSchemasForGoogle: vi.fn(() => {}),
  sanitizeSessionHistory: vi.fn(async ({ messages }: { messages: AgentMessage[] }) => messages),
  sanitizeToolsForGoogle: vi.fn(({ tools }: { tools: unknown[] }) => tools),
}));

vi.mock("./pi-embedded-runner/tool-name-allowlist.js", () => ({
  collectAllowedToolNames: vi.fn(() => []),
}));

vi.mock("./pi-embedded-runner/tool-split.js", () => ({
  splitSdkTools: vi.fn(() => ({ builtInTools: [], customTools: [] })),
}));

vi.mock("../infra/machine-name.js", () => ({
  getMachineDisplayName: vi.fn(async () => "test-host"),
}));

vi.mock("../utils.js", () => ({
  resolveUserPath: vi.fn((value: string) => value),
}));

vi.mock("../utils/message-channel.js", () => ({
  normalizeMessageChannel: vi.fn(() => undefined),
}));

vi.mock("../config/channel-capabilities.js", () => ({
  resolveChannelCapabilities: vi.fn(() => []),
}));

vi.mock("../telegram/inline-buttons.js", () => ({
  resolveTelegramInlineButtonsScope: vi.fn(() => "off"),
}));

vi.mock("../telegram/reaction-level.js", () => ({
  resolveTelegramReactionLevel: vi.fn(() => ({ agentReactionGuidance: undefined })),
}));

vi.mock("../signal/reaction-level.js", () => ({
  resolveSignalReactionLevel: vi.fn(() => ({ agentReactionGuidance: undefined })),
}));

vi.mock("../date-time.js", () => ({
  formatUserTime: vi.fn(() => "now"),
  resolveUserTimeFormat: vi.fn(() => "12h"),
  resolveUserTimezone: vi.fn(() => "UTC"),
}));

vi.mock("./docs-path.js", () => ({
  resolveOpenClawDocsPath: vi.fn(async () => undefined),
}));

vi.mock("./owner-display.js", () => ({
  resolveOwnerDisplaySetting: vi.fn(() => ({
    ownerDisplay: "first_name",
    ownerDisplaySecret: false,
  })),
}));

vi.mock("./channel-tools.js", () => ({
  listChannelSupportedActions: vi.fn(() => []),
  resolveChannelMessageToolHints: vi.fn(() => undefined),
}));

vi.mock("./bash-tools.js", () => ({}));

vi.mock("./defaults.js", () => ({
  DEFAULT_MODEL: "gpt-5.4",
  DEFAULT_PROVIDER: "openai",
}));

vi.mock("./agent-paths.js", () => ({
  resolveOpenClawAgentDir: vi.fn(() => path.join(os.tmpdir(), "openclaw-test-agent")),
}));

vi.mock("./agent-scope.js", () => ({
  resolveSessionAgentIds: vi.fn(() => ({
    defaultAgentId: "main",
    sessionAgentId: "main",
  })),
}));

vi.mock("./session-file-repair.js", () => ({
  repairSessionFileIfNeeded: vi.fn(async () => {}),
}));

vi.mock("./session-tool-result-guard-wrapper.js", () => ({
  guardSessionManager: vi.fn((sessionManager: unknown) => sessionManager),
}));

vi.mock("./session-transcript-repair.js", () => ({
  sanitizeToolUseResultPairing: vi.fn((messages: AgentMessage[]) => messages),
}));

vi.mock("./session-write-lock.js", () => ({
  acquireSessionWriteLock: vi.fn(async () => ({ release: mockState.releaseLockMock })),
  resolveSessionLockMaxHoldFromTimeout: vi.fn(() => 1_000),
}));

vi.mock("./shell-utils.js", () => ({
  detectRuntimeShell: vi.fn(() => "zsh"),
}));

vi.mock("./transcript-policy.js", () => ({
  resolveTranscriptPolicy: vi.fn(() => ({
    allowSyntheticToolResults: false,
    validateGeminiTurns: false,
    validateAnthropicTurns: false,
    repairToolUseResultPairing: false,
  })),
}));

vi.mock("./pi-embedded-runner/compaction-safety-timeout.js", () => ({
  EMBEDDED_COMPACTION_TIMEOUT_MS: 30_000,
  compactWithSafetyTimeout: (...args: unknown[]) => mockState.compactWithSafetyTimeoutMock(...args),
}));

vi.mock("./pi-embedded-runner/extensions.js", () => ({
  buildEmbeddedExtensionFactories: vi.fn(() => []),
}));

vi.mock("./pi-embedded-runner/history.js", () => ({
  getDmHistoryLimitFromSessionKey: vi.fn(() => undefined),
  limitHistoryTurns: vi.fn((messages: AgentMessage[]) => messages),
}));

vi.mock("./pi-embedded-runner/logger.js", () => ({
  log: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    isEnabled: vi.fn(() => false),
  },
}));

vi.mock("./pi-embedded-runner/sandbox-info.js", () => ({
  buildEmbeddedSandboxInfo: vi.fn(() => ""),
}));

vi.mock("./pi-embedded-runner/session-manager-cache.js", () => ({
  prewarmSessionFile: vi.fn(async () => {}),
  trackSessionManagerAccess: vi.fn(() => {}),
}));

vi.mock("./pi-embedded-runner/system-prompt.js", () => ({
  applySystemPromptOverrideToSession: vi.fn(() => {}),
  buildEmbeddedSystemPrompt: vi.fn(() => ""),
  createSystemPromptOverride: vi.fn(() => () => ""),
}));

vi.mock("./pi-embedded-runner/utils.js", () => ({
  describeUnknownError: vi.fn((err: unknown) =>
    err instanceof Error ? (err.stack ?? err.message) : String(err),
  ),
  mapThinkingLevel: vi.fn(() => "off"),
}));

vi.mock("./pi-embedded-runner/wait-for-idle-before-flush.js", () => ({
  flushPendingToolResultsAfterIdle: vi.fn(async () => {}),
}));

vi.mock("../plugins/hook-runner-global.js", () => ({
  getGlobalHookRunner: vi.fn(() => null),
}));

vi.mock("../auto-reply/heartbeat.js", () => ({
  resolveHeartbeatPrompt: vi.fn(() => undefined),
}));

vi.mock("../tts/tts.js", () => ({
  buildTtsSystemPromptHint: vi.fn(() => undefined),
}));

vi.mock("../providers/github-copilot-token.js", () => ({
  resolveCopilotApiToken: vi.fn(async () => ({ token: "copilot-test-token" })),
}));

vi.mock("../routing/session-key.js", () => ({
  isCronSessionKey: vi.fn(() => false),
  isSubagentSessionKey: vi.fn(() => false),
}));

vi.mock("../utils/provider-utils.js", () => ({
  isReasoningTagProvider: vi.fn(() => false),
}));

const { compactEmbeddedPiSessionDirect } = await import("./pi-embedded-runner/compact.js");

describe("compactEmbeddedPiSessionDirect", () => {
  beforeEach(() => {
    mockState.messages = [];
    mockState.compactMock.mockReset();
    mockState.compactWithSafetyTimeoutMock.mockReset();
    mockState.releaseLockMock.mockClear();
    mockState.setRuntimeApiKeyMock.mockClear();
    mockState.disposeMock.mockClear();
    mockState.sessionManagerOpenMock.mockClear();
    mockState.compactWithSafetyTimeoutMock.mockImplementation(
      async (runCompact: () => Promise<unknown>) => runCompact(),
    );
    mockState.compactMock.mockResolvedValue({
      summary: "summary",
      firstKeptEntryId: "entry-1",
      tokensBefore: 12,
      details: {},
    });
  });

  async function runCompaction(messages: AgentMessage[]) {
    mockState.messages = [...messages];
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "openclaw-compact-"));
    const sessionFile = path.join(tempRoot, "session.jsonl");
    try {
      return await compactEmbeddedPiSessionDirect({
        sessionId: "session-test",
        sessionKey: "agent:main:main",
        sessionFile,
        workspaceDir: tempRoot,
      });
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  }

  it("skips compaction when the session has no real conversation messages", async () => {
    const result = await runCompaction([
      castAgentMessage({ role: "system", content: "header", timestamp: Date.now() }),
      castAgentMessage({
        role: "compactionSummary",
        content: [{ type: "text", text: "summary" }],
        timestamp: Date.now(),
      }),
    ]);

    expect(result).toEqual({
      ok: true,
      compacted: false,
      reason: "no real conversation messages",
    });
    expect(mockState.compactWithSafetyTimeoutMock).not.toHaveBeenCalled();
    expect(mockState.compactMock).not.toHaveBeenCalled();
  });

  it("still compacts when the session contains real conversation messages", async () => {
    const result = await runCompaction([
      castAgentMessage({ role: "system", content: "header", timestamp: Date.now() }),
      makeAgentUserMessage({ content: "hello", timestamp: Date.now() }),
      makeAgentAssistantMessage({
        content: [{ type: "text", text: "hi" }],
        timestamp: Date.now(),
      }),
      makeAgentToolResultMessage({
        toolCallId: "call-1",
        toolName: "read_file",
        content: [{ type: "text", text: "done" }],
        timestamp: Date.now(),
      }),
    ]);

    expect(result.ok).toBe(true);
    expect(result.compacted).toBe(true);
    expect(mockState.compactWithSafetyTimeoutMock).toHaveBeenCalledTimes(1);
    expect(mockState.compactMock).toHaveBeenCalledTimes(1);
  });
});
