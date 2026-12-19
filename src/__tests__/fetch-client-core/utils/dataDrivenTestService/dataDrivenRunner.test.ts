import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTests } from "../../../../fetch-client-core/helpers/tests.helper";
import { IRequestModel } from "../../../../fetch-client-core/types/request.types";
import {
	IVariable,
	ICollections,
	ISettings,
} from "../../../../fetch-client-core/types/sidebar.types";
import {
	IDataDrivenConfig,
	IDataDrivenRowResult,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDriven.types";
import {
	IDataDrivenCancelRef,
	runDataDrivenTest,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenRunner";
import {
	FetchConfig,
	apiFetch,
} from "../../../../fetch-client-core/utils/fetchUtil";

const preFetch = vi.hoisted(() => ({
	allow: true,
	message: "",
	runPreRequests: vi.fn(async () => {}),
}));

vi.mock("../../../../fetch-client-core/utils/fetchUtil", () => ({
	apiFetch: vi.fn(),
}));

vi.mock("../../../../fetch-client-core/helpers/tests.helper", () => ({
	executeTests: vi.fn(() => []),
}));

vi.mock("../../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(() => "2026-01-01 10:00:00"),
}));

vi.mock(
	"../../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider",
	() => ({
		CliPreFetchContextProvider: class {
			private variable: IVariable;
			constructor(_c: unknown, _m: unknown, variable: IVariable) {
				this.variable = variable;
			}
			getVariable() {
				return this.variable;
			}
		},
	}),
);

vi.mock(
	"../../../../fetch-client-core/utils/preFetchService/preFetchRunner",
	() => ({
		PreFetchRunner: class {
			RunPreRequests = preFetch.runPreRequests;
			get allow() {
				return preFetch.allow;
			}
			get message() {
				return preFetch.message;
			}
		},
	}),
);

const fetchConfig = {} as FetchConfig;
const collection = { name: "Users API" } as unknown as ICollections;
const requestMap = new Map();
const defaultSettings = {
	preFetch: { requests: [] },
} as unknown as ISettings;

const config = (overrides: Partial<IDataDrivenConfig> = {}) =>
	({
		fileFormat: "csv",
		separator: ",",
		stopOnRowFailure: false,
		...overrides,
	}) as unknown as IDataDrivenConfig;

const makeReq = (overrides: Partial<IRequestModel> = {}) =>
	({
		id: "r1",
		name: "Get user",
		url: "https://api.test/users",
		method: "get",
		tests: [],
		preFetch: { requests: [] },
		...overrides,
	}) as unknown as IRequestModel;

const okResponse = (status = 200, statusText = "OK") => ({
	response: {
		status,
		statusText,
		duration: 50,
		responseData: {},
		responseType: "json",
		size: "10",
	},
	headers: [],
	cookies: [],
});

interface RunOptions {
	requests?: IRequestModel[];
	rows?: Record<string, string>[];
	baseVariable?: IVariable;
	settings?: ISettings;
	cfg?: Partial<IDataDrivenConfig>;
	cancelRef?: IDataDrivenCancelRef;
	onRowResult?: (r: IDataDrivenRowResult) => void;
}

function run(opts: RunOptions = {}) {
	return runDataDrivenTest(
		opts.requests ?? [makeReq()],
		collection,
		requestMap,
		opts.rows ?? [{ id: "1" }],
		opts.baseVariable,
		opts.settings ?? defaultSettings,
		config(opts.cfg),
		fetchConfig,
		opts.cancelRef ?? { cancelled: false },
		opts.onRowResult,
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(apiFetch).mockResolvedValue(okResponse() as never);
	vi.mocked(executeTests).mockReturnValue([] as never);
	preFetch.allow = true;
	preFetch.message = "";
});

describe("runDataDrivenTest", () => {
	describe("summary", () => {
		it("returns the collection name and formatted timestamps", async () => {
			const result = await run();

			expect(result.testName).toBe("Users API");
			expect(result.startTime).toBe("2026-01-01 10:00:00");
			expect(result.endTime).toBe("2026-01-01 10:00:00");
		});

		it("reports totalRows from the data rows and totalRequests from executed results", async () => {
			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }, { id: "3" }],
			});

			expect(result.totalRows).toBe(3);
			expect(result.totalRequests).toBe(6);
			expect(result.rows).toHaveLength(6);
		});

		it("returns an empty result when there are no rows", async () => {
			const result = await run({ rows: [] });

			expect(result.totalRows).toBe(0);
			expect(result.totalRequests).toBe(0);
			expect(result.rows).toEqual([]);
			expect(apiFetch).not.toHaveBeenCalled();
		});
	});

	describe("row and request ordering", () => {
		it("numbers rows from 1 and runs every request for each row in order", async () => {
			const result = await run({
				requests: [
					makeReq({ id: "a", name: "A" }),
					makeReq({ id: "b", name: "B" }),
				],
				rows: [{ id: "1" }, { id: "2" }],
			});

			expect(result.rows.map((r) => [r.rowIndex, r.requestId])).toEqual([
				[1, "a"],
				[1, "b"],
				[2, "a"],
				[2, "b"],
			]);
		});

		it("uses the request name, falling back to the URL when no name is set", async () => {
			const result = await run({
				requests: [makeReq({ name: "" as string, url: "https://api.test/x" })],
			});

			expect(result.rows[0].requestName).toBe("https://api.test/x");
		});
	});

	describe("row variable", () => {
		it("builds a fresh variable per row from the base variable, overriding and appending keys", async () => {
			const baseVariable = {
				id: "b",
				name: "base",
				createdTime: "",
				modifiedTime: "",
				isActive: true,
				data: [
					{ key: "host", value: "old", isChecked: false },
					{ key: "token", value: "t", isChecked: true },
				],
			} as unknown as IVariable;

			await run({
				baseVariable,
				rows: [{ host: "new", extra: "x" }],
			});

			const data = vi.mocked(apiFetch).mock.calls[0][1] as IVariable["data"];
			expect(data).toEqual(
				expect.arrayContaining([
					{ key: "host", value: "new", isChecked: true },
					{ key: "token", value: "t", isChecked: true },
					{ key: "extra", value: "x", isChecked: true },
				]),
			);
		});

		it("does not mutate the base variable", async () => {
			const baseVariable = {
				id: "b",
				name: "base",
				createdTime: "",
				modifiedTime: "",
				isActive: true,
				data: [{ key: "host", value: "old", isChecked: false }],
			} as unknown as IVariable;

			await run({ baseVariable, rows: [{ host: "new" }] });

			expect(baseVariable.data).toEqual([
				{ key: "host", value: "old", isChecked: false },
			]);
		});

		it("does not carry values from one row into the next", async () => {
			await run({
				rows: [{ a: "1" }, { a: "2" }],
			});

			const first = vi.mocked(apiFetch).mock.calls[0][1] as IVariable["data"];
			const second = vi.mocked(apiFetch).mock.calls[1][1] as IVariable["data"];
			expect(first).toEqual([{ key: "a", value: "1", isChecked: true }]);
			expect(second).toEqual([{ key: "a", value: "2", isChecked: true }]);
		});

		it("builds a default variable when no base variable is given", async () => {
			await run({ rows: [{ a: "1" }] });

			expect(apiFetch).toHaveBeenCalledWith(
				expect.anything(),
				[{ key: "a", value: "1", isChecked: true }],
				defaultSettings,
				null,
				fetchConfig,
			);
		});
	});

	describe("response handling", () => {
		it("marks 2xx and 3xx responses as passing", async () => {
			vi.mocked(apiFetch).mockResolvedValueOnce(
				okResponse(301, "Moved") as never,
			);

			const [row] = (await run()).rows;

			expect(row.status).toBe(301);
			expect(row.isError).toBe(false);
		});

		it("marks 4xx and 5xx responses as errors", async () => {
			vi.mocked(apiFetch).mockResolvedValueOnce(
				okResponse(404, "Not Found") as never,
			);

			const [row] = (await run()).rows;

			expect(row.status).toBe(404);
			expect(row.statusText).toBe("Not Found");
			expect(row.isError).toBe(true);
		});

		it("marks a missing response as an error with status 0", async () => {
			vi.mocked(apiFetch).mockResolvedValueOnce(undefined as never);

			const [row] = (await run()).rows;

			expect(row.status).toBe(0);
			expect(row.isError).toBe(true);
		});

		it("records the request method, url and duration", async () => {
			const [row] = (
				await run({
					requests: [
						makeReq({ method: "post", url: "https://api.test/orders" }),
					],
				})
			).rows;

			expect(row.method).toBe("post");
			expect(row.url).toBe("https://api.test/orders");
			expect(typeof row.duration).toBe("number");
		});

		it("attaches the full response model to the row", async () => {
			const [row] = (await run()).rows;

			expect(row.fullResponse).toMatchObject({
				id: "r1",
				response: { status: 200, isError: false },
			});
		});
	});

	describe("tests", () => {
		it("does not run the test executor when the request has no tests", async () => {
			const [row] = (await run()).rows;

			expect(executeTests).not.toHaveBeenCalled();
			expect(row.testTotal).toBe(0);
			expect(row.testPassed).toBe(0);
		});

		it("counts total and passed tests from the executor results", async () => {
			vi.mocked(executeTests).mockReturnValue([
				{ result: true },
				{ result: false },
				{ result: true },
			] as never);

			const [row] = (
				await run({ requests: [makeReq({ tests: [{}] as never })] })
			).rows;

			expect(row.testTotal).toBe(3);
			expect(row.testPassed).toBe(2);
			expect(row.isError).toBe(false);
		});

		it("passes the response model and row data to the test executor", async () => {
			await run({ requests: [makeReq({ tests: [{}] as never })] });

			expect(executeTests).toHaveBeenCalledWith(
				[{}],
				expect.objectContaining({ id: "r1" }),
				[{ key: "id", value: "1", isChecked: true }],
			);
		});
	});

	describe("thrown errors", () => {
		it("records a thrown error as a failed row with its message", async () => {
			vi.mocked(apiFetch).mockRejectedValueOnce(new Error("socket hang up"));

			const [row] = (await run()).rows;

			expect(row.status).toBe(0);
			expect(row.statusText).toBe("Error");
			expect(row.isError).toBe(true);
			expect(row.error).toBe("socket hang up");
			expect(typeof row.duration).toBe("number");
		});

		it("keeps running the remaining requests after a thrown error", async () => {
			vi.mocked(apiFetch)
				.mockRejectedValueOnce(new Error("boom"))
				.mockResolvedValueOnce(okResponse() as never);

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
			});

			expect(result.rows).toHaveLength(2);
			expect(result.rows[1].isError).toBe(false);
		});
	});

	describe("stopOnRowFailure", () => {
		it("stops the whole run at the first failing request", async () => {
			vi.mocked(apiFetch).mockResolvedValueOnce(
				okResponse(500, "Server Error") as never,
			);

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }],
				cfg: { stopOnRowFailure: true },
			});

			expect(apiFetch).toHaveBeenCalledTimes(1);
			expect(result.rows).toHaveLength(1);
		});

		it("keeps going through every row and request when disabled", async () => {
			vi.mocked(apiFetch).mockResolvedValue(
				okResponse(500, "Server Error") as never,
			);

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }],
				cfg: { stopOnRowFailure: false },
			});

			expect(apiFetch).toHaveBeenCalledTimes(4);
			expect(result.rows).toHaveLength(4);
		});

		it("stops on a thrown error as well as a bad status", async () => {
			vi.mocked(apiFetch).mockRejectedValueOnce(new Error("down"));

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }],
				cfg: { stopOnRowFailure: true },
			});

			expect(apiFetch).toHaveBeenCalledTimes(1);
			expect(result.rows).toHaveLength(1);
		});
	});

	describe("cancellation", () => {
		it("runs nothing when cancelled before the start", async () => {
			const result = await run({
				rows: [{ id: "1" }, { id: "2" }],
				cancelRef: { cancelled: true },
			});

			expect(apiFetch).not.toHaveBeenCalled();
			expect(result.rows).toEqual([]);
			expect(result.totalRows).toBe(2);
		});

		it("stops between requests when cancelled mid-run", async () => {
			const cancelRef = { cancelled: false };
			vi.mocked(apiFetch).mockImplementationOnce(async () => {
				cancelRef.cancelled = true;
				return okResponse() as never;
			});

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }],
				cancelRef,
			});

			expect(apiFetch).toHaveBeenCalledTimes(1);
			expect(result.rows).toHaveLength(1);
		});
	});

	describe("onRowResult callback", () => {
		it("is called once per result in execution order", async () => {
			const onRowResult = vi.fn();

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
				rows: [{ id: "1" }, { id: "2" }],
				onRowResult,
			});

			expect(onRowResult).toHaveBeenCalledTimes(4);
			result.rows.forEach((row, i) => {
				expect(onRowResult.mock.calls[i][0]).toBe(row);
			});
		});

		it("is optional", async () => {
			await expect(run()).resolves.toBeDefined();
		});
	});

	describe("pre-requests", () => {
		it("runs collection-level pre-requests before each request, with the request name", async () => {
			const settings = {
				preFetch: { requests: [{ reqId: "login" }] },
			} as unknown as ISettings;

			await run({ settings });

			expect(preFetch.runPreRequests).toHaveBeenCalledWith(
				settings.preFetch,
				0,
				"Get user",
				true,
			);
		});

		it("skips collection-level pre-requests when none are configured", async () => {
			await run();

			expect(preFetch.runPreRequests).not.toHaveBeenCalled();
		});

		it("runs request-level pre-requests and continues when they allow the request", async () => {
			const req = makeReq({
				preFetch: { requests: [{ reqId: "token" }] },
			} as Partial<IRequestModel>);

			const result = await run({ requests: [req] });

			expect(preFetch.runPreRequests).toHaveBeenCalledWith(
				req.preFetch,
				0,
				"Get user",
				false,
			);
			expect(apiFetch).toHaveBeenCalledTimes(1);
			expect(result.rows[0].isError).toBe(false);
		});

		it("records a Pre-Request Failed row and skips the request when pre-requests block it", async () => {
			preFetch.allow = false;
			preFetch.message = "login returned 401";
			const req = makeReq({
				preFetch: { requests: [{ reqId: "token" }] },
			} as Partial<IRequestModel>);

			const [row] = (await run({ requests: [req] })).rows;

			expect(apiFetch).not.toHaveBeenCalled();
			expect(row).toMatchObject({
				statusText: "Pre-Request Failed",
				error: "login returned 401",
				isError: true,
				status: 0,
				duration: 0,
				testTotal: 0,
			});
		});

		it("stops later rows when a pre-request failure occurs and stopOnRowFailure is set", async () => {
			preFetch.allow = false;
			const req = makeReq({
				preFetch: { requests: [{ reqId: "token" }] },
			} as Partial<IRequestModel>);

			const result = await run({
				requests: [req],
				rows: [{ id: "1" }, { id: "2" }],
				cfg: { stopOnRowFailure: true },
			});

			expect(result.rows).toHaveLength(1);
			expect(apiFetch).not.toHaveBeenCalled();
		});

		// Known issue: after a pre-request failure with stopOnRowFailure, the runner sets
		// `stopped` and `continue`s the inner loop, so later requests in the same row still
		// run. This test documents the intended behavior. It is marked `it.fails` so the
		// suite stays green until the source is fixed; once fixed, switch it to `it`.
		it.fails(
			"does not run later requests in the same row after a pre-request failure with stopOnRowFailure",
			async () => {
				preFetch.allow = false;
				const gated = makeReq({
					id: "a",
					preFetch: { requests: [{ reqId: "token" }] },
				} as Partial<IRequestModel>);
				const next = makeReq({ id: "b" });

				await run({
					requests: [gated, next],
					cfg: { stopOnRowFailure: true },
				});

				expect(apiFetch).not.toHaveBeenCalled();
			},
		);
	});

	describe("pass and fail totals", () => {
		it("counts a row with no tests and no error as passed", async () => {
			const result = await run();

			expect(result.passedRequests).toBe(1);
			expect(result.failedRequests).toBe(0);
		});

		it("counts a row with a failing test as failed", async () => {
			vi.mocked(executeTests).mockReturnValue([{ result: false }] as never);

			const result = await run({
				requests: [makeReq({ tests: [{}] as never })],
			});

			expect(result.passedRequests).toBe(0);
			expect(result.failedRequests).toBe(1);
		});

		it("counts a row with an error as failed even when its tests passed", async () => {
			vi.mocked(apiFetch).mockResolvedValueOnce(
				okResponse(500, "Err") as never,
			);
			vi.mocked(executeTests).mockReturnValue([{ result: true }] as never);

			const result = await run({
				requests: [makeReq({ tests: [{}] as never })],
			});

			expect(result.failedRequests).toBe(1);
			expect(result.passedRequests).toBe(0);
		});

		it("keeps passed and failed totals consistent with the row count", async () => {
			vi.mocked(apiFetch)
				.mockResolvedValueOnce(okResponse() as never)
				.mockResolvedValueOnce(okResponse(500, "Err") as never);

			const result = await run({
				requests: [makeReq({ id: "a" }), makeReq({ id: "b" })],
			});

			expect(result.passedRequests + result.failedRequests).toBe(
				result.totalRequests,
			);
		});
	});
});
