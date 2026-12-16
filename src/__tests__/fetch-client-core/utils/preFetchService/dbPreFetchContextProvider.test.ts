import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	mockGetVariableByColId,
	mockGetParentSettings,
	mockGetRequestItem,
	mockGetVariableByIdSync,
	mockUpdateVariableSync,
	mockSetVariable,
} = vi.hoisted(() => ({
	mockGetVariableByColId: vi.fn(),
	mockGetParentSettings: vi.fn(),
	mockGetRequestItem: vi.fn(),
	mockGetVariableByIdSync: vi.fn(),
	mockUpdateVariableSync: vi.fn(),
	mockSetVariable: vi.fn(),
}));

vi.mock("../../../../fetch-client-core/db/collectionDB.repository", () => ({
	Col_Repository_GetVariableByColId: mockGetVariableByColId,
	Col_Repository_GetParentSettings: mockGetParentSettings,
}));

vi.mock("../../../../fetch-client-core/db/mainDB.repository", () => ({
	Main_Repository_GetRequestItem: mockGetRequestItem,
}));

vi.mock("../../../../fetch-client-core/db/variableDB.repository", () => ({
	Var_Repository_GetVariableByIdSync: mockGetVariableByIdSync,
	Var_Repository_UpdateVariableSync: mockUpdateVariableSync,
}));

vi.mock("../../../../fetch-client-core/helpers/tests.helper", () => ({
	setVariable: mockSetVariable,
}));

import { DbPreFetchContextProvider } from "../../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider";
import type { IRunRequest } from "../../../../fetch-client-core/types/prefetch.types";
import type { IRequestModel } from "../../../../fetch-client-core/types/request.types";
import type { IReponseModel } from "../../../../fetch-client-core/types/response.types";
import type { IVariable } from "../../../../fetch-client-core/types/sidebar.types";
import type { IPreFetchContextProvider } from "../../../../fetch-client-core/utils/preFetchService/preFetch.types.ts";

describe("DbPreFetchContextProvider", () => {
	let provider: DbPreFetchContextProvider;
	let request: IRequestModel;
	let variable: IVariable;
	let response: IReponseModel;

	const encryptionKey = "test-encryption-key";

	const createRunRequest = (
		overrides: Partial<IRunRequest> = {},
	): IRunRequest =>
		({
			reqId: "request-1",
			parentId: "folder-1",
			colId: "collection-1",
			...overrides,
		}) as IRunRequest;

	const createResponse = (status: number): IReponseModel =>
		({
			response: {
				status,
			},
		}) as IReponseModel;

	beforeEach(() => {
		vi.resetAllMocks();

		provider = new DbPreFetchContextProvider();

		request = {
			setvar: [{}, {}],
		} as unknown as IRequestModel;

		variable = {
			id: "variable-1",
		} as IVariable;

		response = createResponse(200);

		mockGetVariableByColId.mockResolvedValue("variable-1");
		mockGetVariableByIdSync.mockResolvedValue(variable);
		mockGetParentSettings.mockResolvedValue({
			enabled: true,
		});
		mockGetRequestItem.mockResolvedValue(request);
		mockSetVariable.mockReturnValue(variable);
		mockUpdateVariableSync.mockResolvedValue(variable);
	});

	describe("loadRequestContext", () => {
		it("should load the request context successfully", async () => {
			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(result).toBeDefined();
			expect(result?.request).toBe(request);
			expect(result?.variable).toBe(variable);
			expect(result?.parentSettings).toEqual({
				enabled: true,
			});
		});

		it("should retrieve the variable ID using the collection ID", async () => {
			await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(mockGetVariableByColId).toHaveBeenCalledWith("collection-1");
		});

		it("should retrieve the variable using its ID and encryption key", async () => {
			await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(mockGetVariableByIdSync).toHaveBeenCalledWith(
				"variable-1",
				encryptionKey,
			);
		});

		it("should use an empty parent ID when parentId equals colId", async () => {
			await provider.loadRequestContext(
				createRunRequest({
					parentId: "collection-1",
					colId: "collection-1",
				}),
				"parent",
				encryptionKey,
			);

			expect(mockGetParentSettings).toHaveBeenCalledWith("collection-1", "");
		});

		it("should use the actual parent ID when parentId differs from colId", async () => {
			await provider.loadRequestContext(
				createRunRequest({
					parentId: "folder-1",
					colId: "collection-1",
				}),
				"parent",
				encryptionKey,
			);

			expect(mockGetParentSettings).toHaveBeenCalledWith(
				"collection-1",
				"folder-1",
			);
		});

		it("should retrieve the request using the request ID", async () => {
			await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(mockGetRequestItem).toHaveBeenCalledWith("request-1");
		});

		it("should return undefined when the request does not exist", async () => {
			mockGetRequestItem.mockResolvedValue(undefined);

			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(result).toBeUndefined();
		});

		it("should still retrieve variable and parent settings when the request is missing", async () => {
			mockGetRequestItem.mockResolvedValue(undefined);

			await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(mockGetVariableByColId).toHaveBeenCalled();
			expect(mockGetVariableByIdSync).toHaveBeenCalled();
			expect(mockGetParentSettings).toHaveBeenCalled();
		});

		it("should support a null encryption key", async () => {
			await provider.loadRequestContext(createRunRequest(), "parent", null);

			expect(mockGetVariableByIdSync).toHaveBeenCalledWith("variable-1", null);
		});

		it("should return undefined variable when no variable is found", async () => {
			mockGetVariableByIdSync.mockResolvedValue(undefined);

			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(result?.variable).toBeUndefined();
		});

		it("should return the parent settings returned by the repository", async () => {
			const settings = {
				timeout: 5000,
				enabled: false,
			};

			mockGetParentSettings.mockResolvedValue(settings);

			const result = await provider.loadRequestContext(
				createRunRequest(),
				"parent",
				encryptionKey,
			);

			expect(result?.parentSettings).toBe(settings);
		});
	});

	describe("getVariable", () => {
		it("should always return undefined", () => {
			expect(provider.getVariable()).toBeUndefined();
		});
	});

	describe("updateVariable", () => {
		it("should update the variable when all conditions are satisfied", async () => {
			const updatedVariable = {
				id: "variable-1",
				variables: [],
			} as unknown as IVariable;

			mockSetVariable.mockReturnValue(updatedVariable);
			mockUpdateVariableSync.mockResolvedValue(updatedVariable);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).toHaveBeenCalledWith(
				variable,
				request.setvar,
				response,
			);

			expect(mockUpdateVariableSync).toHaveBeenCalledWith(
				updatedVariable,
				encryptionKey,
			);

			expect(result).toBe(updatedVariable);
		});

		it("should not update when response status is zero", async () => {
			response = createResponse(0);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should not update when response status is negative", async () => {
			response = createResponse(-1);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should not update when response status is 400", async () => {
			response = createResponse(400);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should update when response status is 399", async () => {
			response = createResponse(399);

			await provider.updateVariable(request, variable, response, encryptionKey);

			expect(mockSetVariable).toHaveBeenCalled();
			expect(mockUpdateVariableSync).toHaveBeenCalled();
		});

		it("should not update when setvar contains only one item", async () => {
			request = {
				setvar: [{}],
			} as unknown as IRequestModel;

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should not update when setvar is empty", async () => {
			request = {
				setvar: [],
			} as unknown as IRequestModel;

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should update when setvar contains more than one item", async () => {
			request = {
				setvar: [{}, {}, {}],
			} as unknown as IRequestModel;

			await provider.updateVariable(request, variable, response, encryptionKey);

			expect(mockSetVariable).toHaveBeenCalled();
			expect(mockUpdateVariableSync).toHaveBeenCalled();
		});

		it("should not update when variable is undefined", async () => {
			const result = await provider.updateVariable(
				request,
				undefined,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBeUndefined();
		});

		it("should not update when variable has no ID", async () => {
			variable = {} as IVariable;

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(mockSetVariable).not.toHaveBeenCalled();
			expect(mockUpdateVariableSync).not.toHaveBeenCalled();
			expect(result).toBe(variable);
		});

		it("should pass a null encryption key to the update repository", async () => {
			await provider.updateVariable(request, variable, response, null);

			expect(mockUpdateVariableSync).toHaveBeenCalledWith(variable, null);
		});

		it("should return the value returned by the update repository", async () => {
			const persistedVariable = {
				id: "variable-1",
				persisted: true,
			} as unknown as IVariable;

			mockUpdateVariableSync.mockResolvedValue(persistedVariable);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(result).toBe(persistedVariable);
		});

		it("should return the original variable when update conditions are not met", async () => {
			response = createResponse(500);

			const result = await provider.updateVariable(
				request,
				variable,
				response,
				encryptionKey,
			);

			expect(result).toBe(variable);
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
