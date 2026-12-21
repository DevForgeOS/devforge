# DevForge Guide

This extension presents a small, bundled find-and-replace lesson using the editor's webview and Search command. In the guide, **Open VS Code Search** opens the native Search view; it does not edit files, run a dry run, or confirm a replacement. Navigating the lesson saves position in workspace state and does not assert that a task was completed. There is no model call, network connection, subscription check, or raw interaction log in this extension.

From a prepared repository checkout with the pinned `lib/vscode` submodule and root dependencies installed, build from the repository root using `pnpm exec tsc -p extensions/devforge-guide`, then run `node --test extensions/devforge-guide/tests/lesson.test.cjs`. The tests include an extension-host mock, not a real browser or a code-server deployment. A browser-hosted installation and integration with the DevForge native review gate remain to be verified.

Lesson data is validated at runtime against a bounded allowlist. The host owns the mapping from `openSearch` to the native command; the lesson and webview cannot provide an arbitrary command identifier.
