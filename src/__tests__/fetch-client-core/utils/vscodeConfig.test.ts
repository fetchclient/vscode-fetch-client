// vscodeConfig.test.ts
// Place this file in the same folder as the module under test and adjust the
// import below to match its filename.
import { describe, it, expect, beforeEach, vi } from "vitest";
import * as config from "../../../fetch-client-core/utils/vscodeConfig";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => {
	const store: Record<string, unknown> = {};
	const getMock = vi.fn((key: string, defaultValue?: unknown) =>
		key in store ? store[key] : defaultValue,
	);
	const updateMock = vi.fn();
	const theme = { kind: 2 };
	const cache = { value: "" };
	return { store, getMock, updateMock, theme, cache };
});

vi.mock("vscode", () => ({
	env: { sessionId: "session-123" },
	window: { activeColorTheme: h.theme },
	workspace: {
		getConfiguration: vi.fn(() => ({
			get: h.getMock,
			update: h.updateMock,
		})),
	},
	ConfigurationTarget: { Global: 1 },
}));

vi.mock("../../../fetch-client-core/db/dbHelper", () => ({
	getExtLocalDbPath: vi.fn(() => "/ext/db"),
}));

vi.mock("../../../fetch-client-core/consts/requestTypes.consts", () => ({
	responseTypes: {
		layoutConfigResponse: "layoutConfigResponse",
		configResponse: "configResponse",
		themeResponse: "themeResponse",
	},
}));

vi.mock("../../../fetch-client-core/utils/commonConfig", () => ({
	get variableEncryptionKeyCache() {
		return h.cache.value;
	},
}));

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
	for (const key of Object.keys(h.store)) {
		delete h.store[key];
	}
	h.cache.value = "";
	vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Read-only accessors
// ---------------------------------------------------------------------------

describe("boolean accessors", () => {
	const cases: Array<[string, () => boolean, string, boolean, boolean]> = [
		[
			"getSSLConfiguration",
			config.getSSLConfiguration,
			"SSLCheck",
			true,
			false,
		],
		[
			"getRequestTabOption",
			config.getRequestTabOption,
			"separateRequestTab",
			false,
			true,
		],
		["getLogOption", config.getLogOption, "log", false, true],
		[
			"getRunMainRequestOption",
			config.getRunMainRequestOption,
			"runMainRequest",
			true,
			false,
		],
		[
			"getSaveToWorkspaceConfiguration",
			config.getSaveToWorkspaceConfiguration,
			"saveToWorkspace",
			false,
			true,
		],
		[
			"getResponseSaveConfiguration",
			config.getResponseSaveConfiguration,
			"saveResponse",
			false,
			true,
		],
		[
			"getVariableEncryptionFCConfiguration",
			config.getVariableEncryptionFCConfiguration,
			"encryptedVariables",
			false,
			true,
		],
		[
			"getHeadersConfiguration",
			config.getHeadersConfiguration,
			"headersCaseSensitive",
			true,
			false,
		],
	];

	it.each(cases)(
		"%s returns default and stored boolean",
		(_name, accessor, key, def, stored) => {
			expect(accessor()).toBe(def);
			h.store[key] = stored;
			expect(accessor()).toBe(stored);
		},
	);
});

describe("string accessors", () => {
	const cases: Array<[string, () => string, string, string, string]> = [
		[
			"getHistoryLimitConfiguration",
			config.getHistoryLimitConfiguration,
			"historyLimit",
			"25",
			"50",
		],
		[
			"getHistoryViewConfiguration",
			config.getHistoryViewConfiguration,
			"historyView",
			"Folder",
			"Flat",
		],
		[
			"getProtocolConfiguration",
			config.getProtocolConfiguration,
			"defaultProtocol",
			"http",
			"https",
		],
		[
			"getWorkspacePathConfiguration",
			config.getWorkspacePathConfiguration,
			"workspacePath",
			"",
			"/tmp/ws",
		],
		[
			"getCustomDbPathConfiguration",
			config.getCustomDbPathConfiguration,
			"customDbPath",
			"",
			"/custom",
		],
		[
			"getDbPathConfiguration",
			config.getDbPathConfiguration,
			"dbPath",
			"Default",
			"Workspace",
		],
	];

	it.each(cases)(
		"%s returns default and stored string",
		(_name, accessor, key, def, stored) => {
			expect(accessor()).toBe(def);
			h.store[key] = stored;
			expect(accessor()).toBe(stored);
		},
	);
});

describe("read-only config accessors", () => {
	it("getLayoutConfiguration returns default layout", () => {
		expect(config.getLayoutConfiguration()).toEqual({
			type: "layoutConfigResponse",
			layoutConfigData: "Horizontal Split",
		});
	});

	it("getLayoutConfiguration returns stored layout", () => {
		h.store["layout"] = "Vertical Split";
		expect(config.getLayoutConfiguration().layoutConfigData).toBe(
			"Vertical Split",
		);
	});

	it("getConfiguration returns serialized config and theme", () => {
		h.store["timeOut"] = 5000;
		const result = config.getConfiguration();

		expect(result.type).toBe("configResponse");
		expect(result.theme).toBe(2);
		expect(JSON.parse(result.configData)).toBeDefined();
	});

	it("getVSCodeTheme returns the active theme kind", () => {
		expect(config.getVSCodeTheme()).toEqual({
			type: "themeResponse",
			theme: 2,
		});
	});

	it("getTimeOutConfiguration returns default and stored timeout", () => {
		expect(config.getTimeOutConfiguration()).toBe(120000);
		h.store["timeOut"] = 30000;
		expect(config.getTimeOutConfiguration()).toBe(30000);
	});

	it("getTlsCertificate returns empty array by default", () => {
		expect(config.getTlsCertificate()).toEqual([]);
	});

	it("getSecretCacheTtlMs defaults to 0", () => {
		expect(config.getSecretCacheTtlMs()).toBe(0);
	});

	it("getFallbackRegion is undefined by default", () => {
		expect(config.getFallbackRegion()).toBeUndefined();
		h.store["awsDefaultRegion"] = "us-east-1";
		expect(config.getFallbackRegion()).toBe("us-east-1");
	});

	it("getSharedDBConfiguration always returns false", () => {
		h.store["sharedDB"] = true;
		expect(config.getSharedDBConfiguration()).toBe(false);
	});
});

describe("responseLimitConfiguration", () => {
	it("converts the default 5 MB limit to bytes", () => {
		expect(config.responseLimitConfiguration()).toBe(5 * 1048576);
	});

	it("converts a stored limit to bytes", () => {
		h.store["responseLimit"] = 10;
		expect(config.responseLimitConfiguration()).toBe(10 * 1048576);
	});
});

describe("getVariableEncryptionKey", () => {
	it("returns the configured key when no cache is set", () => {
		h.store["variableEncryptionKey"] = "config-key";
		expect(config.getVariableEncryptionKey()).toBe("config-key");
	});

	it("prefers the in-memory cache over configuration", () => {
		h.store["variableEncryptionKey"] = "config-key";
		h.cache.value = "cached-key";
		expect(config.getVariableEncryptionKey()).toBe("cached-key");
	});

	it("returns empty string when neither is set", () => {
		expect(config.getVariableEncryptionKey()).toBe("");
	});
});

describe("getExportCollectionConfiguration", () => {
	it("defaults to 'Without Variable'", () => {
		expect(config.getExportCollectionConfiguration()).toBe("Without Variable");
	});

	it.each(["Variable with value", "Variable without value"] as const)(
		"passes through valid value %s",
		(value) => {
			h.store["exportCollectionWithVariables"] = value;
			expect(config.getExportCollectionConfiguration()).toBe(value);
		},
	);

	it("maps legacy boolean true to 'Variable with value'", () => {
		h.store["exportCollectionWithVariables"] = true;
		expect(config.getExportCollectionConfiguration()).toBe(
			"Variable with value",
		);
	});

	it("maps legacy boolean false to 'Without Variable'", () => {
		h.store["exportCollectionWithVariables"] = false;
		expect(config.getExportCollectionConfiguration()).toBe("Without Variable");
	});

	it("falls back to 'Without Variable' for unknown values", () => {
		h.store["exportCollectionWithVariables"] = "garbage";
		expect(config.getExportCollectionConfiguration()).toBe("Without Variable");
	});
});

describe("getSSL / TLS / headers edge cases", () => {
	it("returns stored TLS certificates", () => {
		const certs = [{ host: "example.com" }] as any;
		h.store["tlsConfiguration"] = certs;
		expect(config.getTlsCertificate()).toBe(certs);
	});
});

// ---------------------------------------------------------------------------
// Updaters
// ---------------------------------------------------------------------------

describe("updateDbPathConfiguration", () => {
	it("writes dbPath to global settings", () => {
		config.updateDbPathConfiguration("Custom Path");
		expect(h.updateMock).toHaveBeenCalledWith("dbPath", "Custom Path", 1);
	});
});

describe("updateVariableEncryption / updateVariableEncryptionKey", () => {
	it("writes encryptedVariables to global settings", () => {
		config.updateVariableEncryption(true);
		expect(h.updateMock).toHaveBeenCalledWith("encryptedVariables", true, 1);
	});

	it("writes variableEncryptionKey to global settings", () => {
		config.updateVariableEncryptionKey("secret");
		expect(h.updateMock).toHaveBeenCalledWith(
			"variableEncryptionKey",
			"secret",
			1,
		);
	});
});

describe("updateWorkspacePathConfiguration", () => {
	it("writes the given path to global settings", () => {
		config.updateWorkspacePathConfiguration("/some/path");
		expect(h.updateMock).toHaveBeenCalledWith("workspacePath", "/some/path", 1);
	});
});

describe("updateSaveToWorkspaceConfiguration", () => {
	it("enables saving and sets the workspace path to the ext DB path", () => {
		config.updateSaveToWorkspaceConfiguration(true);

		expect(h.updateMock).toHaveBeenCalledWith("saveToWorkspace", true, 1);
		expect(h.updateMock).toHaveBeenCalledWith("workspacePath", "/ext/db", 1);
	});

	it("disables saving and clears the workspace path", () => {
		config.updateSaveToWorkspaceConfiguration(false);

		expect(h.updateMock).toHaveBeenCalledWith("saveToWorkspace", false, 1);
		expect(h.updateMock).toHaveBeenCalledWith("workspacePath", "", 1);
	});
});
