import type { Memento } from "vscode";
import { describe, expect, it, vi } from "vitest";
import { LocalStorageService } from "../../../fetch-client-vscode/utils/localStorageService";

vi.mock("vscode", () => ({}));

const setup = () => {
	const storage = { get: vi.fn(), update: vi.fn() };
	const service = new LocalStorageService(storage as unknown as Memento);
	return { storage, service };
};

describe("LocalStorageService", () => {
	describe("getValue", () => {
		it("reads the key with null as the default", () => {
			const { storage, service } = setup();
			storage.get.mockReturnValue("abc");

			expect(service.getValue<string>("token")).toBe("abc");
			expect(storage.get).toHaveBeenCalledWith("token", null);
		});

		it("returns null when the storage returns its default", () => {
			const { storage, service } = setup();
			storage.get.mockReturnValue(null);

			expect(service.getValue("missing")).toBeNull();
		});

		it("returns stored objects as the same reference", () => {
			const { storage, service } = setup();
			const value = { id: 1 };
			storage.get.mockReturnValue(value);

			expect(service.getValue("obj")).toBe(value);
		});
	});

	describe("setValue", () => {
		it("writes the key and value to storage", () => {
			const { storage, service } = setup();

			service.setValue("token", "abc");

			expect(storage.update).toHaveBeenCalledWith("token", "abc");
		});

		it.each([0, "", false])("stores the falsy value %j", (value) => {
			const { storage, service } = setup();

			service.setValue("k", value);

			expect(storage.update).toHaveBeenCalledWith("k", value);
		});

		it("passes objects through without serializing them", () => {
			const { storage, service } = setup();
			const value = { nested: { a: 1 } };

			service.setValue("cfg", value);

			expect(storage.update).toHaveBeenCalledWith("cfg", value);
		});
	});
});
