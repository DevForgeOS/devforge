import { promises as fs } from "fs"
import * as path from "path"
import type { Frame, Page } from "playwright"
import { describe, test, expect } from "./baseFixture"

test.use({ trace: "off", video: "off", screenshot: "off" })

describe("DevForge hosted MCP native review", ["--disable-workspace-trust"], {}, () => {
  test("requests a native preview and applies only after local approval", async ({ codeServer, codeServerPage }, testInfo) => {
    test.setTimeout(120_000)
    const page = codeServerPage.page
    const replacementErrors: string[] = []
    const listenForReplacementErrors = (candidate: Page) => candidate.on("console", (message) => {
      const text = message.text()
      if (text.includes("DevForge native replacement failed during")) replacementErrors.push(text.slice(0, 2000))
    })
    page.context().pages().forEach(listenForReplacementErrors)
    page.context().on("page", listenForReplacementErrors)
    const workspace = await codeServer.workspaceDir
    const file = path.join(workspace, "devforge-review-fixture.txt")
    const original = "first old phrase\nsecond old phrase\n"
    const expected = "first new phrase\nsecond new phrase\n"
    await fs.writeFile(file, original)

    // The bridge configuration contains a bearer secret. Keep it in memory and
    // do not attach the clipboard or HTTP request headers to test reports.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await expect(page.getByText("DevForge MCP", { exact: false }).first()).toBeVisible({ timeout: 30_000 })
    await codeServerPage.executeCommandViaMenus("DevForge: Start MCP Bridge and Copy Configuration")
    await expect(page.getByText("DevForge MCP bridge is running.", { exact: false }).first()).toBeVisible()
    console.log("DevForge bridge started")
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    const config = JSON.parse(clipboard).mcpServers.devforge as { url: string; headers: { Authorization: string } }
    console.log("Bridge configuration read")
    expect(new URL(config.url).hostname).toBe("127.0.0.1")
    const unauthorized = await fetch(config.url, { method: "POST" })
    expect(unauthorized.status).toBe(403)

    let id = 0
    const call = async (method: string, params: object) => {
      const response = await fetch(config.url, {
        method: "POST",
        headers: { ...config.headers, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      })
      expect(response.status).toBe(200)
      const body = await response.json() as { result?: { structuredContent?: Record<string, unknown>; tools?: { name: string }[] }; error?: unknown }
      expect(body.error).toBeUndefined()
      return body.result!
    }
    const tools = await call("tools/list", {})
    console.log("MCP tool inventory received")
    expect(tools.tools?.some((tool) => tool.name === "ide_execute_intent")).toBe(true)
    const result = await call("tools/call", { name: "ide_execute_intent", arguments: { request: { intent: "find_replace", query: "old phrase", replacement: "new phrase", scope: "devforge-review-fixture.txt" } } })
    console.log("MCP native search request returned")
    expect(result.structuredContent).toMatchObject({ route: "ide_native_search_review", status: "awaiting_review" })
    expect(await fs.readFile(file, "utf8")).toBe(original)

    // Evidence sharing requires a separate local decision. This test client
    // checks the proposed fixture edits; it does not claim to run an AI model.
    const { requestId, revision } = result.structuredContent!
    const evidenceCall = call("tools/call", { name: "ide_native_search_evidence", arguments: { requestId, revision, offset: 0, limit: 20 } })
    let sharingPage: Page | undefined
    await expect.poll(async () => {
      for (const candidate of page.context().pages()) {
        if (await candidate.getByRole("button", { name: "Share this preview" }).isVisible().catch(() => false)) { sharingPage = candidate; return true }
      }
      return false
    }, { timeout: 30_000 }).toBe(true)
    await sharingPage!.getByRole("button", { name: "Share this preview" }).click()
    const evidence = (await evidenceCall).structuredContent!
    expect(evidence).toMatchObject({ status: "ok", total: 2, nextOffset: null, contentTruncated: false })
    expect(evidence.matches).toMatchObject([{ before: "old phrase", after: "new phrase" }, { before: "old phrase", after: "new phrase" }])
    const advisory = await call("tools/call", { name: "ide_native_search_submit_review", arguments: { requestId, revision, verdict: "reviewed", findings: [] } })
    expect(advisory.structuredContent).toMatchObject({ status: "recorded", assistantReview: "reviewed" })
    expect(await fs.readFile(file, "utf8")).toBe(original)

    // Desktop and browser workbenches can place the review in different pages.
    let review: Frame | undefined
    await expect.poll(async () => {
      for (const candidate of page.context().pages()) {
        for (const frame of candidate.frames()) {
          if (await frame.getByRole("heading", { name: "Review your changes" }).count().catch(() => 0)) {
            review = frame
            return true
          }
        }
      }
      return false
    }, { timeout: 30_000 }).toBe(true)
    await review!.page().screenshot({ path: testInfo.outputPath("native-review.png") })
    await review!.getByRole("button", { name: "Replace all reviewed files…" }).click()
    expect(await fs.readFile(file, "utf8")).toBe(original)
    let confirmationPage: Page | undefined
    await expect.poll(async () => {
      for (const candidate of page.context().pages()) {
        if (await candidate.locator(".monaco-dialog-box").isVisible().catch(() => false)) { confirmationPage = candidate; return true }
      }
      return false
    }, { timeout: 30_000 }).toBe(true)
    await confirmationPage!.screenshot({ path: testInfo.outputPath("native-confirmation.png") })
    await confirmationPage!.locator(".monaco-dialog-box").getByRole("button", { name: "Cancel" }).click()
    expect(await fs.readFile(file, "utf8")).toBe(original)
    await review!.getByRole("button", { name: "Replace all reviewed files…" }).click()
    await confirmationPage!.locator(".monaco-dialog-box").getByRole("button", { name: /replace/i }).click()
    const completion = review!.getByText("VS Code completed the replacement. Check the editor for save state.")
    const failure = review!.getByText("VS Code could not verify the completed changes", { exact: false })
    await expect(completion.or(failure)).toBeVisible({ timeout: 30_000 })
    expect(await failure.count(), `Native apply failed: ${replacementErrors.join("\n") || "no browser diagnostic recorded"}`).toBe(0)
    await expect.poll(() => fs.readFile(file, "utf8"), { timeout: 30_000 }).toBe(expected)
  })
})
