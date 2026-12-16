import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSetVariable, mockResolveParentSettings } = vi.hoisted(() => ({
	mockSetVariable: vi.fn(),
	mockResolveParentSettings: vi.fn(),
}));

vi.mock("../../../../fetch-client-core/helpers/tests.helper", () => ({
	setVariable: mockSetVariable,
}));

vi.mock("../../../../fetch-client-core/helpers/settings.helper", () => ({
	resolveParentSettings: mockResolveParentSettings,
}));

import { CliPreFetchContextProvider } from "../../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider";
import type { IPreFetchContextProvider } from "../../../../fetch-client-core/utils/preFetchService/preFetch.types.ts";
import type { IReponseModel } from "../../../../fetch-client-core/types/response.types";
import type { IRequestModel } from "../../../../fetch-client-core/types/request.types";
import type { IRunRequest } from "../../../../fetch-client-core/types/prefetch.types";
import type {
	IVariable,
	ICollections,
} from "../../../../fetch-client-core/types/sidebar.types";

describe("CliPreFetchContextProvider", () => {
	let collection: ICollections;
	let request: IRequestModel;
	let variable: IVariable;
	let response: IReponseModel;
	let requestMap: Map<string, IRequestModel>;
	let provider: CliPreFetchContextProvider;

	const createRunRequest = (
		overrides: Record<string, unknown> = {},
	): IRunRequest =>
		({
			reqId: "request-1",
			parentId: "collection-1",
			colId: "collection-1",
			...overrides,
		}) as IRunRequest;

	beforeEach(() => {
		vi.clearAllMocks();

		collection = {} as ICollections;
		request = {
			setvar: [],
		} as unknown as IRequestModel;

		variable = {
			variables: [],
		} as unknown as IVariable;

		response = {} as IReponseModel;

		requestMap = new Map([["request-1", request]]);

		mockResolveParentSettings.mockReturnValue({
			enabled: true,
		});

		provider = new CliPreFetchContextProvider(collection, requestMap, variable);
	});

	describe("constructor and variable getters", () => {
		it("should initialize with the supplied variable", () => {
			expect(provider.variable).toBe(variable);
		});

		it("should return the variable using the variable getter", () => {
			expect(provider.variable).toBe(variable);
		});

		it("should return the variable using getVariable()", () => {
			expect(provider.getVariable()).toBe(variable);
		});

		it("should support an undefined initial variable", () => {
			const instance = new CliPreFetchContextProvider(
				collection,
				requestMap,
				undefined,
			);

			expect(instance.variable).toBeUndefined();
			expect(instance.getVariable()).toBeUndefined();
		});
	});

	describe("loadRequestContext", () => {
		it("should load the request context when the request exists", async () => {
			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				null,
			);

			expect(result).toBeDefined();
			expect(result?.request).toBe(request);
			expect(result?.variable).toBe(variable);
			expect(result?.parentSettings).toEqual({
				enabled: true,
			});
		});

		it("should return undefined when the request does not exist", async () => {
			const result = await provider.loadRequestContext(
				createRunRequest({
					reqId: "missing-request",
				}),
				"parent",
				null,
			);

			expect(result).toBeUndefined();
			expect(mockResolveParentSettings).not.toHaveBeenCalled();
		});

		it("should resolve parent settings with an empty parent ID when parentId equals colId", async () => {
			await provider.loadRequestContext(
				createRunRequest({
					parentId: "collection-1",
					colId: "collection-1",
				}),
				"parent",
				null,
			);

			expect(mockResolveParentSettings).toHaveBeenCalledWith(collection, "");
		});

		it("should resolve parent settings using the actual parent ID", async () => {
			await provider.loadRequestContext(
				createRunRequest({
					parentId: "folder-1",
					colId: "collection-1",
				}),
				"parent",
				null,
			);

			expect(mockResolveParentSettings).toHaveBeenCalledWith(
				collection,
				"folder-1",
			);
		});

		it("should pass the current variable into the request context", async () => {
			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				null,
			);

			expect(result?.variable).toBe(variable);
		});

		it("should return undefined variable in context when no variable is configured", async () => {
			const instance = new CliPreFetchContextProvider(
				collection,
				requestMap,
				undefined,
			);

			const result = await instance.loadRequestContext(
				createRunRequest(),
				"parent",
				null,
			);

			expect(result?.variable).toBeUndefined();
		});

		it("should use the settings returned by resolveParentSettings", async () => {
			const parentSettings = {
				timeout: 5000,
				enabled: false,
			};

			mockResolveParentSettings.mockReturnValue(parentSettings);

			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				null,
			);

			expect(result?.parentSettings).toBe(parentSettings);
		});
	});

	describe("updateVariable", () => {
		it("should return undefined when the variable is undefined", async () => {
			const instance = new CliPreFetchContextProvider(
				collection,
				requestMap,
				undefined,
			);

			const result = await instance.updateVariable(
				request,
				undefined,
				response,
				null,
			);

			expect(result).toBeUndefined();
			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(instance.getVariable()).toBeUndefined();
		});

		it("should call setVariable with the correct arguments", async () => {
			const updatedVariable = {
				variables: ["updated"],
			} as unknown as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);

			await provider.updateVariable(request, variable, response, null);

			expect(mockSetVariable).toHaveBeenCalledWith(
				variable,
				request.setvar,
				response,
			);
		});

		it("should return the updated variable", async () => {
			const updatedVariable = {
				variables: ["updated"],
			} as unknown as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				null,
			);

			expect(result).toBe(updatedVariable);
		});

		it("should update the variable stored in memory", async () => {
			const updatedVariable = {
				variables: ["updated"],
			} as unknown as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);

			await provider.updateVariable(request, variable, response, null);

			expect(provider.getVariable()).toBe(updatedVariable);
			expect(provider.variable).toBe(updatedVariable);
		});

		it("should use the updated variable in subsequent request contexts", async () => {
			const updatedVariable = {
				variables: ["updated"],
			} as unknown as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);

			await provider.updateVariable(request, variable, response, null);

			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				null,
			);

			expect(result?.variable).toBe(updatedVariable);
		});

		it("should support an empty updated variable returned by setVariable", async () => {
			const updatedVariable = {} as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				null,
			);

			expect(result).toBe(updatedVariable);
			expect(provider.getVariable()).toBe(updatedVariable);
		});
	});

	describe("interface implementation", () => {
		it("should implement IPreFetchContextProvider", () => {
			const instance: IPreFetchContextProvider = provider;

			expect(instance).toBe(provider);
			expect(typeof instance.loadRequestContext).toBe("function");
			expect(typeof instance.getVariable).toBe("function");
			expect(typeof instance.updateVariable).toBe("function");
		});
	});
});
