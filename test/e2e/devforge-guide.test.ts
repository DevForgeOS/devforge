import { describe, test, expect } from "./baseFixture"

describe("DevForge Guide", ["--disable-workspace-trust"], {}, () => {
  test("opens a guide and the native Search view", async ({ codeServerPage }, testInfo) => {
    await codeServerPage.executeCommandViaMenus("DevForge: Open Find and Replace Guide")
    const guide = codeServerPage.page.frameLocator("iframe.webview.ready").frameLocator("#active-frame")
    await expect(guide.getByRole("heading", { name: "Find text in your project" })).toBeVisible()
    await codeServerPage.page.screenshot({ path: testInfo.outputPath("guide.png") })
    await guide.getByRole("button", { name: "Open VS Code Search" }).click()
    await expect(codeServerPage.page.getByRole("textbox", { name: /Search: Type Search Term/ })).toBeVisible()
    await guide.getByRole("button", { name: "Next" }).click()
    await expect(guide.getByRole("heading", { name: "Review the matches" })).toBeVisible()
  })
})
