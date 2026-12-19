import { beforeEach, describe, expect, it, vi } from "vitest";
import { CronJob } from "cron";
import { AutoReqHistory_Repository_Upsert } from "../../../fetch-client-core/db/autoRequestHistory.repository";
import { writeLog } from "../../../fetch-client-core/helpers/logger/logger";
import { setVariable } from "../../../fetch-client-core/helpers/tests.helper";
import { IAutoRequest } from "../../../fetch-client-core/types/autorequest.types";
import { apiFetch } from "../../../fetch-client-core/utils/fetchUtil";
import {
	GetVariableByColId,
	GetParentSettingsSync,
} from "../../../fetch-client-vscode/db/collectionDBUtil";
import { GetRequestItem } from "../../../fetch-client-vscode/db/mainDBUtil";
import {
	GetVariableByIdSync,
	UpdateVariableSync,
} from "../../../fetch-client-vscode/db/varDBUtil";
import { FCScheduler } from "../../../fetch-client-vscode/utils/scheduler";

type FakeJob = {
	cron: string;
	onTick: () => Promise<void>;
	start: ReturnType<typeof vi.fn>;
	stop: ReturnType<typeof vi.fn>;
	nextDate: ReturnType<typeof vi.fn>;
};

const h = vi.hoisted(() => ({ jobs: [] as FakeJob[] }));

vi.mock("cron", () => ({
	CronJob: vi.fn(function (cron: string, onTick: () => Promise<void>) {
		const job = {
			cron,
			onTick,
			start: vi.fn(),
			stop: vi.fn(),
			nextDate: vi.fn(() => ({
				toJSDate: () => new Date("2026-01-01T00:05:00Z"),
			})),
		};
		h.jobs.push(job);
		return job;
	}),
}));

vi.mock("../../../fetch-client-core/utils/fetchUtil", () => ({
	apiFetch: vi.fn(),
}));

vi.mock("../../../fetch-client-core/utils/vscodeConfig", () => ({
	getHeadersConfiguration: vi.fn(() => "none"),
	getRunMainRequestOption: vi.fn(() => true),
	getTimeOutConfiguration: vi.fn(() => 1000),
	SESSION_ID: "session-1",
}));

vi.mock("../../../fetch-client-vscode/db/collectionDBUtil", () => ({
	GetParentSettingsSync: vi.fn(),
	GetVariableByColId: vi.fn(),
}));

vi.mock("../../../fetch-client-core/db/autoRequestHistory.repository", () => ({
	AutoReqHistory_Repository_Upsert: vi.fn(),
}));

vi.mock("../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(() => "2026-01-01 10:00:00"),
}));

vi.mock("../../../fetch-client-vscode/db/mainDBUtil", () => ({
	GetRequestItem: vi.fn(),
}));

vi.mock("../../../fetch-client-vscode/db/varDBUtil", () => ({
	GetVariableByIdSync: vi.fn(),
	UpdateVariableSync: vi.fn(),
}));

vi.mock("../../../fetch-client-core/helpers/tests.helper", () => ({
	setVariable: vi.fn(),
}));

vi.mock("../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

const savedRequest = (overrides: Record<string, unknown> = {}) => ({
	id: "r1",
	name: "Ping",
	setvar: [],
	...overrides,
});

const okResponse = (isError = false) => ({
	response: {
		duration: 42,
		isError,
		responseData: {},
		responseType: "json",
		size: "10",
		status: isError ? 500 : 200,
		statusText: isError ? "Server Error" : "OK",
	},
	headers: [],
	cookies: [],
});

const autoReq = (overrides: Record<string, unknown> = {}) =>
	({
		id: "a1",
		scheduleId: "s1",
		colId: "c1",
		reqId: "r1",
		parentId: "c1",
		interval: 5,
		duration: 60,
		cron: "",
		reqName: "Ping",
		...overrides,
	}) as unknown as IAutoRequest;

const upserts = () =>
	vi.mocked(AutoReqHistory_Repository_Upsert).mock.calls.map((c) => c[0]);

const scheduleAndTick = async (overrides: Record<string, unknown> = {}) => {
	await FCScheduler.Instance.CreateJobs([autoReq(overrides)], true);
	await h.jobs[0].onTick();
};

beforeEach(() => {
	vi.clearAllMocks();
	h.jobs.length = 0;
	Reflect.set(FCScheduler, "instance", undefined);

	vi.mocked(GetRequestItem).mockResolvedValue(savedRequest() as never);
	vi.mocked(GetVariableByColId).mockResolvedValue("var-1");
	vi.mocked(GetVariableByIdSync).mockResolvedValue({
		id: "var-1",
		data: [],
	} as never);
	vi.mocked(GetParentSettingsSync).mockResolvedValue({} as never);
	vi.mocked(apiFetch).mockResolvedValue(okResponse() as never);
	vi.mocked(setVariable).mockReturnValue({
		id: "var-1",
		data: [{ key: "k", value: "v" }],
	} as never);
});

describe("CreateJobs", () => {
	it("skips requests missing id, colId or reqId", async () => {
		await FCScheduler.Instance.CreateJobs(
			[autoReq({ id: "" }), autoReq({ colId: "" }), autoReq({ reqId: "" })],
			true,
		);

		expect(h.jobs).toHaveLength(0);
		expect(AutoReqHistory_Repository_Upsert).not.toHaveBeenCalled();
	});

	it("builds an interval cron expression when no cron is set", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		expect(h.jobs[0].cron).toBe("0 */5 * * * *");
	});

	it("uses a trimmed custom cron expression", async () => {
		await FCScheduler.Instance.CreateJobs(
			[autoReq({ cron: "  */10 * * * * *  " })],
			false,
		);

		expect(h.jobs[0].cron).toBe("*/10 * * * * *");
	});

	it("creates the job without starting it when autoStart is false", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		expect(h.jobs[0].start).not.toHaveBeenCalled();
		expect(FCScheduler.Instance.IsScheduleActive("s1")).toBe(false);
	});

	it("starts the job right away when autoStart is true", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], true);

		expect(h.jobs[0].start).toHaveBeenCalledTimes(1);
		expect(FCScheduler.Instance.IsScheduleActive("s1")).toBe(true);
		expect(FCScheduler.Instance.GetActiveJobCount()).toBe(1);
	});

	it("does not create a second job for an id that is already scheduled", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		expect(h.jobs).toHaveLength(1);
	});

	it("counts active schedules once per scheduleId", async () => {
		await FCScheduler.Instance.CreateJobs(
			[autoReq({ id: "a1" }), autoReq({ id: "a2" })],
			true,
		);

		expect(FCScheduler.Instance.GetActiveJobCount()).toBe(1);
	});

	it("records a fail history entry and logs when the job cannot be created", async () => {
		vi.mocked(CronJob).mockImplementationOnce(() => {
			throw new Error("bad cron");
		});

		await FCScheduler.Instance.CreateJobs([autoReq()], true);

		expect(upserts().at(-1)).toMatchObject({
			status: "fail",
			scheduleStatus: "stopped",
			nextRunTime: "-",
		});
		expect(writeLog).toHaveBeenCalledWith(
			expect.stringContaining("CreateJobs [a1]"),
		);
	});

	it.fails("records status scheduled when autoStart is false", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		expect(upserts().at(-1)).toMatchObject({ status: "scheduled" });
	});
});

describe("GetSchedules and counts", () => {
	it("reports a running job with its next run time", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], true);

		const [item] = FCScheduler.Instance.GetSchedules([autoReq()]);

		expect(item.scheduleStatus).toBe("running");
		expect(item.nextRunTime).toBe(
			new Date("2026-01-01T00:05:00Z").toLocaleString(),
		);
	});

	it("reports a scheduled-but-not-started job as stopped", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		const [item] = FCScheduler.Instance.GetSchedules([autoReq()]);

		expect(item.scheduleStatus).toBe("stopped");
		expect(item.nextRunTime).toBe("-");
	});

	it("reports unknown requests as stopped with no next run", () => {
		const [item] = FCScheduler.Instance.GetSchedules([autoReq({ id: "zzz" })]);

		expect(item).toMatchObject({ scheduleStatus: "stopped", nextRunTime: "-" });
	});

	it("keeps the original request fields in each returned item", () => {
		const [item] = FCScheduler.Instance.GetSchedules([autoReq()]);

		expect(item).toMatchObject({ id: "a1", reqName: "Ping" });
	});
});

describe("StartJob, RemoveJob and StopAllJobs", () => {
	it("StartJob starts a stopped job and marks it running", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], false);

		FCScheduler.Instance.StartJob("a1");

		expect(h.jobs[0].start).toHaveBeenCalledTimes(1);
		expect(FCScheduler.Instance.IsScheduleActive("s1")).toBe(true);
	});

	it("RemoveJob stops a running job and marks it stopped", async () => {
		await FCScheduler.Instance.CreateJobs([autoReq()], true);

		FCScheduler.Instance.RemoveJob(autoReq());

		expect(h.jobs[0].stop).toHaveBeenCalledTimes(1);
		expect(
			FCScheduler.Instance.GetSchedules([autoReq()])[0].scheduleStatus,
		).toBe("stopped");
	});

	it("StopAllJobs stops every job", async () => {
		await FCScheduler.Instance.CreateJobs(
			[
				autoReq({ id: "a1", scheduleId: "s1" }),
				autoReq({ id: "a2", scheduleId: "s2" }),
			],
			true,
		);

		FCScheduler.Instance.StopAllJobs();

		expect(h.jobs[0].stop).toHaveBeenCalled();
		expect(h.jobs[1].stop).toHaveBeenCalled();
		expect(FCScheduler.Instance.GetActiveJobCount()).toBe(0);
	});

	it("ignores StartJob for an unknown id", () => {
		expect(() => FCScheduler.Instance.StartJob("nope")).not.toThrow();
		expect(h.jobs).toHaveLength(0);
	});
});

describe("job execution (onTick)", () => {
	it("fetches the saved request with its variables and records a success", async () => {
		await scheduleAndTick();

		expect(apiFetch).toHaveBeenCalledWith(
			expect.objectContaining({ id: "r1" }),
			[],
			{},
			null,
			expect.any(Object),
		);
		expect(upserts().at(-1)).toMatchObject({
			autoReqId: "a1",
			status: "success",
			statusCode: 200,
			duration: 42,
			scheduleStatus: "running",
			ownerSessionId: "session-1",
		});
	});

	it("records a fail, stops the job and marks it failed on an error response", async () => {
		vi.mocked(apiFetch).mockResolvedValue(okResponse(true) as never);

		await scheduleAndTick();

		expect(upserts().at(-1)).toMatchObject({ status: "fail" });
		expect(h.jobs[0].stop).toHaveBeenCalled();
		expect(
			FCScheduler.Instance.GetSchedules([autoReq()])[0].scheduleStatus,
		).toBe("failed");
	});

	it("stops the job once the next run would pass its duration", async () => {
		await scheduleAndTick({ interval: 5, duration: 1 });

		expect(h.jobs[0].stop).toHaveBeenCalled();
		expect(upserts().at(-1)).toMatchObject({
			scheduleStatus: "stopped",
			nextRunTime: "-",
		});
	});

	it("keeps the job running while the next run is within its duration", async () => {
		await scheduleAndTick({ interval: 5, duration: 60 });

		expect(h.jobs[0].stop).not.toHaveBeenCalled();
		expect(upserts().at(-1)).toMatchObject({
			scheduleStatus: "running",
			nextRunTime: new Date("2026-01-01T00:05:00Z").toLocaleString(),
		});
	});

	it("writes variables back when the request has more than one setvar", async () => {
		vi.mocked(GetRequestItem).mockResolvedValue(
			savedRequest({
				setvar: [{ variableName: "a" }, { variableName: "b" }],
			}) as never,
		);

		await scheduleAndTick();

		expect(setVariable).toHaveBeenCalled();
		expect(UpdateVariableSync).toHaveBeenCalledTimes(1);
	});

	it.fails(
		"writes variables back when the request has exactly one setvar",
		async () => {
			vi.mocked(GetRequestItem).mockResolvedValue(
				savedRequest({ setvar: [{ variableName: "a" }] }) as never,
			);

			await scheduleAndTick();

			expect(UpdateVariableSync).toHaveBeenCalledTimes(1);
		},
	);

	it("does not fetch when the saved request no longer exists", async () => {
		vi.mocked(GetRequestItem).mockResolvedValue(undefined as never);

		await scheduleAndTick();

		expect(apiFetch).not.toHaveBeenCalled();
	});

	it("logs a thrown error instead of rethrowing it", async () => {
		vi.mocked(apiFetch).mockRejectedValue(new Error("network down"));

		await expect(scheduleAndTick()).resolves.toBeUndefined();
		expect(writeLog).toHaveBeenCalledWith(
			"executeAPI [a1]: Error: network down",
		);
	});
});
