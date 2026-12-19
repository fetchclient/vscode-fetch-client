export const workspace = {
	getConfiguration: () => ({
		get: <T>(_key: string, defaultValue?: T) => defaultValue,
		has: () => false,
		update: async () => {},
	}),
	workspaceFolders: undefined,
	onDidChangeConfiguration: () => ({ dispose() {} }),
};

export const window = {
	showInformationMessage: async () => undefined,
	showWarningMessage: async () => undefined,
	showErrorMessage: async () => undefined,
	createOutputChannel: () => ({
		appendLine() {},
		append() {},
		show() {},
		dispose() {},
	}),
};

export const commands = {
	registerCommand: () => ({ dispose() {} }),
	executeCommand: async () => undefined,
};

export const Uri = {
	file: (p: string) => ({ fsPath: p, path: p, scheme: "file" }),
	joinPath: (base: { fsPath: string }, ...parts: string[]) => ({
		fsPath: [base.fsPath, ...parts].join("/"),
	}),
};

export const ConfigurationTarget = {
	Global: 1,
	Workspace: 2,
	WorkspaceFolder: 3,
};
export const env = { appRoot: "", language: "en" };
