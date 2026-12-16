import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import type * as vscode from "vscode";
import { CodeChallengeMethod } from "../../fetch-client-core/types/auth.types";

const {
	mockReplaceDataWithVariable,
	mockAsExternalUri,
	mockOpenExternal,
	mockUriParse,
} = vi.hoisted(() => ({
	mockReplaceDataWithVariable: vi.fn(),
	mockAsExternalUri: vi.fn(),
	mockOpenExternal: vi.fn(),
	mockUriParse: vi.fn(),
}));

vi.mock("../../fetch-client-core/helpers/variable.server.helper", () => ({
	replaceDataWithVariable: mockReplaceDataWithVariable,
}));

vi.mock("vscode", () => ({
	env: {
		uriScheme: "vscode",
		asExternalUri: mockAsExternalUri,
		openExternal: mockOpenExternal,
	},
	Uri: {
		parse: mockUriParse,
	},
}));

import { OAuthAuthorizationService } from "../../fetch-client-vscode/oauthAuthorizationService";

describe("OAuthAuthorizationService", () => {
	let service: OAuthAuthorizationService;
	let webview: vscode.Webview;
	let context: vscode.ExtensionContext;

	const redirectUri = "https://vscode.dev/redirect";

	const request = {
		authorizationUrl: "https://auth.example.com/authorize",
		clientId: "test-client",
		scope: "openid profile",
		usePkce: false,
	};

	const createCallbackUri = (query: string) =>
		({
			query,
		}) as vscode.Uri;

	const getOpenedAuthorizationUrl = (index = 0): URL => {
		const openedUri = mockOpenExternal.mock.calls[index][0] as {
			toString: () => string;
		};

		return new URL(openedUri.toString());
	};

	const getState = (): string =>
		getOpenedAuthorizationUrl().searchParams.get("state")!;

	beforeEach(() => {
		vi.resetAllMocks();

		webview = {
			postMessage: vi.fn().mockResolvedValue(true),
		} as unknown as vscode.Webview;

		context = {
			extension: {
				id: "publisher.extension",
			},
		} as unknown as vscode.ExtensionContext;

		mockUriParse.mockImplementation((value: string) => ({
			toString: () => value,
			query: new URL(value).searchParams.toString(),
		}));

		mockAsExternalUri.mockImplementation(async () => ({
			toString: () => redirectUri,
		}));

		mockOpenExternal.mockResolvedValue(true);

		mockReplaceDataWithVariable.mockImplementation(
			async (value: string, variables: Record<string, string>) =>
				value.replace(
					/\{\{(\w+)\}\}/g,
					(_match: string, key: string) => variables[key] ?? "",
				),
		);

		service = new OAuthAuthorizationService(context);
	});

	describe("start", () => {
		it("should start OAuth authorization successfully", async () => {
			await service.start(webview, request);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationStarted",
				redirectUri,
			});

			expect(mockOpenExternal).toHaveBeenCalledTimes(1);
		});

		it("should construct the authorization URL with required parameters", async () => {
			await service.start(webview, request);

			const url = getOpenedAuthorizationUrl();

			expect(url.origin).toBe("https://auth.example.com");
			expect(url.pathname).toBe("/authorize");
			expect(url.searchParams.get("response_type")).toBe("code");
			expect(url.searchParams.get("client_id")).toBe("test-client");
			expect(url.searchParams.get("redirect_uri")).toBe(redirectUri);
			expect(url.searchParams.get("state")).toBeTruthy();
		});

		it("should generate a unique state for each authorization request", async () => {
			await service.start(webview, request);
			await service.start(webview, request);

			const firstState = getOpenedAuthorizationUrl(0).searchParams.get("state");

			const secondState =
				getOpenedAuthorizationUrl(1).searchParams.get("state");

			expect(firstState).toBeTruthy();
			expect(secondState).toBeTruthy();
			expect(firstState).not.toBe(secondState);
		});

		it("should create the expected callback URI", async () => {
			await service.start(webview, request);

			expect(mockUriParse).toHaveBeenCalledWith(
				"vscode://publisher.extension/oauth/callback",
			);

			expect(mockAsExternalUri).toHaveBeenCalledTimes(1);
		});

		it("should substitute variables in authorization URL and client ID", async () => {
			const variableRequest = {
				...request,
				authorizationUrl: "https://{{host}}/authorize",
				clientId: "{{clientId}}",
				variableData: {
					host: "auth.example.com",
					clientId: "dynamic-client",
				},
			};

			await service.start(webview, variableRequest);

			const url = getOpenedAuthorizationUrl();

			expect(url.origin).toBe("https://auth.example.com");
			expect(url.searchParams.get("client_id")).toBe("dynamic-client");
		});

		it("should substitute variables in scope, audience and resource", async () => {
			const variableRequest = {
				...request,
				scope: "{{scope}}",
				audience: "{{audience}}",
				resource: "{{resource}}",
				variableData: {
					scope: "openid email",
					audience: "https://api.example.com",
					resource: "https://resource.example.com",
				},
			};

			await service.start(webview, variableRequest);

			const url = getOpenedAuthorizationUrl();

			expect(url.searchParams.get("scope")).toBe("openid email");
			expect(url.searchParams.get("audience")).toBe("https://api.example.com");
			expect(url.searchParams.get("resource")).toBe(
				"https://resource.example.com",
			);
		});

		it("should use an empty variable object when variableData is undefined", async () => {
			await service.start(webview, request);

			expect(mockReplaceDataWithVariable).toHaveBeenCalledWith(
				request.authorizationUrl,
				{},
			);
			expect(mockReplaceDataWithVariable).toHaveBeenCalledWith(
				request.clientId,
				{},
			);
		});

		it("should omit scope when it is empty", async () => {
			await service.start(webview, {
				...request,
				scope: "",
			});

			expect(getOpenedAuthorizationUrl().searchParams.has("scope")).toBe(false);
		});

		it("should omit audience when it is empty", async () => {
			await service.start(webview, {
				...request,
				audience: "",
			});

			expect(getOpenedAuthorizationUrl().searchParams.has("audience")).toBe(
				false,
			);
		});

		it("should omit resource when it is empty", async () => {
			await service.start(webview, {
				...request,
				resource: "",
			});

			expect(getOpenedAuthorizationUrl().searchParams.has("resource")).toBe(
				false,
			);
		});

		it("should omit audience and resource when not provided", async () => {
			await service.start(webview, request);

			const url = getOpenedAuthorizationUrl();

			expect(url.searchParams.has("audience")).toBe(false);
			expect(url.searchParams.has("resource")).toBe(false);
		});

		it("should report an error when authorization URL is empty", async () => {
			await service.start(webview, {
				...request,
				authorizationUrl: "",
			});

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "Authorization URL and Client ID are required.",
			});

			expect(mockOpenExternal).not.toHaveBeenCalled();
		});

		it("should report an error when client ID is empty", async () => {
			await service.start(webview, {
				...request,
				clientId: "",
			});

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "Authorization URL and Client ID are required.",
			});

			expect(mockOpenExternal).not.toHaveBeenCalled();
		});

		it("should report an error when authorization URL is invalid", async () => {
			await service.start(webview, {
				...request,
				authorizationUrl: "invalid-url",
			});

			expect(webview.postMessage).toHaveBeenCalledWith(
				expect.objectContaining({
					type: "oauthAuthorizationError",
				}),
			);

			expect(mockOpenExternal).not.toHaveBeenCalled();
		});

		it("should report an error when variable substitution fails", async () => {
			mockReplaceDataWithVariable.mockRejectedValueOnce(
				new Error("Variable resolution failed"),
			);

			await service.start(webview, request);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "Variable resolution failed",
			});
		});

		it("should report an error when external URI resolution fails", async () => {
			mockAsExternalUri.mockRejectedValue(
				new Error("External URI resolution failed"),
			);

			await service.start(webview, request);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "External URI resolution failed",
			});

			expect(mockOpenExternal).not.toHaveBeenCalled();
		});

		it("should report an error when opening the external URL fails", async () => {
			mockOpenExternal.mockRejectedValue(new Error("Unable to open browser"));

			await service.start(webview, request);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "Unable to open browser",
			});
		});

		it("should handle non-Error exceptions", async () => {
			mockOpenExternal.mockRejectedValue("Unexpected failure");

			await service.start(webview, request);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationError",
				error: "Unexpected failure",
			});
		});
	});

	describe("PKCE", () => {
		it("should not add PKCE parameters when usePkce is false", async () => {
			await service.start(webview, {
				...request,
				usePkce: false,
			});

			const url = getOpenedAuthorizationUrl();

			expect(url.searchParams.has("code_challenge")).toBe(false);
			expect(url.searchParams.has("code_challenge_method")).toBe(false);
		});

		it("should generate an S256 code challenge when PKCE is enabled", async () => {
			await service.start(webview, {
				...request,
				usePkce: true,
				codeChallengeMethod: CodeChallengeMethod.S256,
			});

			const url = getOpenedAuthorizationUrl();

			expect(url.searchParams.get("code_challenge")).toBeTruthy();
			expect(url.searchParams.get("code_challenge_method")).toBe(
				CodeChallengeMethod.S256,
			);
		});

		it("should generate a valid S256 challenge from the code verifier", async () => {
			await service.start(webview, {
				...request,
				usePkce: true,
				codeChallengeMethod: CodeChallengeMethod.S256,
			});

			const url = getOpenedAuthorizationUrl();
			const state = url.searchParams.get("state")!;

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "authorization-code",
					}).toString(),
				),
			);

			const codeMessage = vi
				.mocked(webview.postMessage)
				.mock.calls.map(([message]) => message as Record<string, unknown>)
				.find((message) => message.type === "oauthAuthorizationCode");

			expect(codeMessage).toBeDefined();

			const verifier = codeMessage?.codeVerifier as string;

			const expectedChallenge = createHash("sha256")
				.update(verifier)
				.digest("base64url");

			expect(url.searchParams.get("code_challenge")).toBe(expectedChallenge);
		});

		it("should use S256 as the default PKCE method", async () => {
			await service.start(webview, {
				...request,
				usePkce: true,
			});

			const url = getOpenedAuthorizationUrl();

			expect(url.searchParams.get("code_challenge_method")).toBe(
				CodeChallengeMethod.S256,
			);
		});

		it("should generate a code verifier when PKCE is enabled", async () => {
			await service.start(webview, {
				...request,
				usePkce: true,
			});

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "test-code",
					}).toString(),
				),
			);

			const message = vi
				.mocked(webview.postMessage)
				.mock.calls.map(([value]) => value as Record<string, unknown>)
				.find((value) => value.type === "oauthAuthorizationCode");

			expect(message?.codeVerifier).toBeTruthy();
			expect(typeof message?.codeVerifier).toBe("string");
		});
	});

	describe("handleUri", () => {
		it("should post the authorization code to the webview", async () => {
			await service.start(webview, request);

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "authorization-code",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenCalledWith({
				type: "oauthAuthorizationCode",
				code: "authorization-code",
				redirectUri,
			});
		});

		it("should include the code verifier when PKCE is enabled", async () => {
			await service.start(webview, {
				...request,
				usePkce: true,
			});

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "authorization-code",
					}).toString(),
				),
			);

			const message = vi
				.mocked(webview.postMessage)
				.mock.calls.map(([value]) => value as Record<string, unknown>)
				.find((value) => value.type === "oauthAuthorizationCode");

			expect(message?.codeVerifier).toBeTruthy();
			expect(message?.redirectUri).toBe(redirectUri);
		});

		it("should not include code verifier when PKCE is disabled", async () => {
			await service.start(webview, request);

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "authorization-code",
					}).toString(),
				),
			);

			const message = vi
				.mocked(webview.postMessage)
				.mock.calls.map(([value]) => value as Record<string, unknown>)
				.find((value) => value.type === "oauthAuthorizationCode");

			expect(message).toBeDefined();
			expect(message).not.toHaveProperty("codeVerifier");
		});

		it("should ignore callbacks without state", async () => {
			await service.start(webview, request);

			const callCount = vi.mocked(webview.postMessage).mock.calls.length;

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						code: "authorization-code",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenCalledTimes(callCount);
		});

		it("should ignore callbacks with an unknown state", async () => {
			await service.start(webview, request);

			const callCount = vi.mocked(webview.postMessage).mock.calls.length;

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state: "unknown-state",
						code: "authorization-code",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenCalledTimes(callCount);
		});

		it("should report an OAuth error returned by the authorization server", async () => {
			await service.start(webview, request);

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						error: "access_denied",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenLastCalledWith({
				type: "oauthAuthorizationError",
				error: "access_denied",
			});
		});

		it("should report an error when authorization code is missing", async () => {
			await service.start(webview, request);

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenLastCalledWith({
				type: "oauthAuthorizationError",
				error: "The authorization server did not return a code.",
			});
		});

		it("should prioritize the OAuth error when both error and code are present", async () => {
			await service.start(webview, request);

			const state = getState();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						error: "access_denied",
						code: "authorization-code",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenLastCalledWith({
				type: "oauthAuthorizationError",
				error: "access_denied",
			});
		});

		it("should consume the pending authorization after a callback", async () => {
			await service.start(webview, request);

			const state = getState();

			const callback = createCallbackUri(
				new URLSearchParams({
					state,
					code: "authorization-code",
				}).toString(),
			);

			service.handleUri(callback);

			const callCount = vi.mocked(webview.postMessage).mock.calls.length;

			service.handleUri(callback);

			expect(webview.postMessage).toHaveBeenCalledTimes(callCount);
		});

		it("should consume pending authorization after an error callback", async () => {
			await service.start(webview, request);

			const state = getState();

			const callback = createCallbackUri(
				new URLSearchParams({
					state,
					error: "access_denied",
				}).toString(),
			);

			service.handleUri(callback);

			const callCount = vi.mocked(webview.postMessage).mock.calls.length;

			service.handleUri(callback);

			expect(webview.postMessage).toHaveBeenCalledTimes(callCount);
		});

		it("should handle an empty callback query", async () => {
			await service.start(webview, request);

			const callCount = vi.mocked(webview.postMessage).mock.calls.length;

			service.handleUri(createCallbackUri(""));

			expect(webview.postMessage).toHaveBeenCalledTimes(callCount);
		});
	});

	describe("dispose", () => {
		it("should clear pending authorizations", async () => {
			await service.start(webview, request);

			const state = getState();

			service.dispose();

			service.handleUri(
				createCallbackUri(
					new URLSearchParams({
						state,
						code: "authorization-code",
					}).toString(),
				),
			);

			expect(webview.postMessage).toHaveBeenCalledTimes(1);
		});

		it("should allow dispose to be called multiple times", () => {
			expect(() => {
				service.dispose();
				service.dispose();
			}).not.toThrow();
		});

		it("should implement vscode.Disposable", () => {
			const disposable: vscode.Disposable = service;

			expect(disposable).toBe(service);
			expect(typeof disposable.dispose).toBe("function");
		});
	});
});
