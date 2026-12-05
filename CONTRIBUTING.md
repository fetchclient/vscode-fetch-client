# Contributing to Fetch Client

First of all, thank you for your interest in contributing to **Fetch Client**! We welcome contributions from developers and the open-source community.

Whether you are fixing a bug, improving documentation, suggesting a feature, or contributing code, every contribution helps make Fetch Client better.

## Table of Contents

- [Getting Started](#getting-started)
- [Development Setup](#development-setup)
- [Project Guidelines](#project-guidelines)
- [Making Changes](#making-changes)
- [Code Quality](#code-quality)
- [Testing](#testing)
- [Submitting a Pull Request](#submitting-a-pull-request)
- [Reporting Bugs](#reporting-bugs)
- [Suggesting Features](#suggesting-features)
- [Security Vulnerabilities](#security-vulnerabilities)
- [Community Guidelines](#community-guidelines)

## Getting Started

Before contributing, please:

1. Check the existing [issues](https://github.com/fetchclient/vscode-fetch-client/issues) to see whether the issue has already been reported.
2. For significant changes, open an issue first to discuss your proposed implementation.
3. Fork the repository.
4. Create a new branch for your changes.

We recommend discussing major changes before investing significant development effort.

## Development Setup

### Prerequisites

Make sure you have the following installed:

- [Node.js](https://nodejs.org/) (22 or compatible project-supported version)
- [npm](https://www.npmjs.com/)
- [Visual Studio Code](https://code.visualstudio.com/)
- Git

### Clone the Repository

```bash
git clone https://github.com/fetchclient/vscode-fetch-client.git
cd vscode-fetch-client
```

### Install Dependencies

```bash
npm install
```

### Start Development

Open the project in Visual Studio Code:

```bash
code .
```

Use the VS Code **Run and Debug** view to launch the extension development host with the project's configured development launch configuration.

Refer to the project documentation for additional setup instructions.

## Project Guidelines

When contributing code, please follow these guidelines:

- Use TypeScript for application development.
- Follow the existing project architecture and coding conventions.
- Prefer reusable and maintainable components.
- Keep changes focused on a single feature or issue.
- Avoid introducing unnecessary dependencies.
- Handle errors appropriately and provide meaningful error messages.
- Consider backward compatibility when modifying existing functionality.
- Do not commit generated files, build artifacts, credentials, or sensitive information.
- Update documentation whenever functionality or behavior changes.

## Making Changes

Create a separate branch for each feature or bug fix.

### Branch Naming Convention

We recommend the following naming conventions:

| Type          | Prefix      | Example                    |
| ------------- | ----------- | -------------------------- |
| Feature       | `feature/`  | `feature/new-api-tool`     |
| Bug fix       | `fix/`      | `fix/request-timeout`      |
| Documentation | `docs/`     | `docs/update-cli-guide`    |
| Refactoring   | `refactor/` | `refactor/request-service` |
| Performance   | `perf/`     | `perf/database-caching`    |

Example:

```bash
git checkout -b feature/my-new-feature
```

### Commit Messages

Write clear and meaningful commit messages describing your changes.

We recommend using conventional commit prefixes:

- `feat:` New functionality
- `fix:` Bug fixes
- `docs:` Documentation changes
- `refactor:` Code refactoring
- `perf:` Performance improvements
- `test:` Adding or updating tests
- `chore:` Maintenance and tooling changes

Examples:

```text
feat: add support for custom request headers
fix: resolve query parameter encoding issue
docs: update CLI documentation
test: add request validation tests
```

## Code Quality

All contributions should maintain the quality and consistency of the project.

Please ensure that:

- Code follows the existing formatting conventions.
- TypeScript types are properly defined.
- No unnecessary `any` types are introduced.
- No unused imports or variables remain.
- Error handling is implemented where appropriate.
- Security-sensitive functionality is implemented carefully.
- No hardcoded credentials, API keys, or secrets are committed.

Run the relevant linting, formatting, and type-checking scripts defined in `package.json` before submitting your changes.

## Testing

Testing is an important part of every contribution.

Before submitting a pull request:

1. Add or update unit tests for your changes.
2. Verify existing tests continue to pass.
3. Test affected functionality manually when appropriate.
4. Check for regressions in related features.
5. Verify that the extension and CLI continue to work when your changes affect them.

Run the test commands configured in the project.

Contributions should include appropriate tests whenever new functionality or bug fixes are introduced.

## Submitting a Pull Request

Once your changes are ready:

1. Ensure your branch is up to date with the latest target branch.
2. Run the relevant tests and quality checks.
3. Commit your changes with meaningful commit messages.
4. Push your branch to your fork.
5. Open a pull request against the upstream repository.

Your pull request should include:

- A clear and descriptive title.
- A summary of the changes.
- The reason for the changes.
- Related issue numbers, if applicable.
- Screenshots or recordings for UI changes, where relevant.
- Test results or testing details.

### Pull Request Guidelines

- Keep pull requests focused and reasonably sized.
- Avoid unrelated changes in the same pull request.
- Ensure all relevant checks pass.
- Respond constructively to review feedback.
- Update your pull request when changes are requested.

Pull requests will be reviewed before merging. Maintainers may request modifications to ensure code quality, consistency, security, and maintainability.

## Reporting Bugs

If you encounter a bug, please report it through the [GitHub Issues](https://github.com/fetchclient/vscode-fetch-client/issues) page.

Include the following information:

- A clear description of the issue.
- Steps to reproduce the problem.
- Expected behavior.
- Actual behavior.
- Relevant error messages or logs.
- Fetch Client version.
- Operating system and environment details.
- Screenshots or recordings, if applicable.

Please check existing issues before creating a new one to avoid duplicates.

## Suggesting Features

We welcome ideas and suggestions that can improve Fetch Client.

When proposing a new feature:

- Explain the problem or use case.
- Describe the expected behavior.
- Provide examples or screenshots when possible.
- Explain how the feature could benefit other users.

Submit feature requests through [GitHub Issues](https://github.com/fetchclient/vscode-fetch-client/issues).

For larger changes, please discuss the proposal with the maintainers before implementation.

## Security Vulnerabilities

Security is a priority for Fetch Client.

Please do not report security vulnerabilities through public GitHub issues.

Instead, report security concerns privately through the repository's [GitHub Security Advisories](https://github.com/fetchclient/vscode-fetch-client/security/advisories/new) feature.

Include sufficient information to help the maintainers understand and reproduce the vulnerability.

Please allow maintainers reasonable time to investigate and address the issue before publicly disclosing it.

## Community Guidelines

We expect all contributors to:

- Be respectful and inclusive.
- Communicate clearly and constructively.
- Accept feedback professionally.
- Respect different opinions and technical approaches.
- Focus discussions on improving the project.
- Follow the project's contribution and security guidelines.

## Thank You

Your contributions, feedback, and suggestions help Fetch Client grow and improve.

Thank you for being part of the Fetch Client open-source community!

**Happy Coding!** 🚀

---

**Project:** [Fetch Client](https://github.com/fetchclient/vscode-fetch-client)
**Documentation:** [https://fetchclient.github.io/](https://fetchclient.github.io/)
**Issues:** [GitHub Issues](https://github.com/fetchclient/vscode-fetch-client/issues)
