import fs from "node:fs";
import path, { resolve } from "node:path";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const dirname = import.meta.dirname;
const notionClipboardPayload = process.env.NOTION_CLIPBOARD_FILE
  ? fs.readFileSync(process.env.NOTION_CLIPBOARD_FILE, "utf8")
  : "";

export default defineConfig({
  define: {
    __NOTION_CLIPBOARD_PAYLOAD__: JSON.stringify(notionClipboardPayload),
  },
  resolve: {
    alias: {
      "@acme/ui": resolve(dirname, "./src"),
      "@acme/ui/shadcn": resolve(dirname, "./src/shadcn"),
      "@acme/ui/lib": resolve(dirname, "./src/lib"),
      "@acme/ui/lib/utils": resolve(dirname, "./src/lib/utils.ts"),
      "@acme/ui/shadcn/button-group": resolve(
        dirname,
        "./src/shadcn/button-group.tsx",
      ),
    },
  },
  test: {
    // Four projects run together and three of them each drive a chromium
    // instance, so a full run oversubscribes the machine (load ~2x core count).
    // Under that contention the heaviest tests — a Lexical editor mounting a
    // table, a story's first browser paint — overshoot vitest's 5s default and
    // fail with "Test timed out", while passing in ~1s on their own. Give them
    // headroom here; a genuine hang still surfaces well inside 15s.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // globals: true,
    // environment: "jsdom",
    // setupFiles: ["./.storybook/vitest-setup.ts"],
    // include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    // coverage: {
    //   provider: "v8",
    //   reporter: ["text", "json", "html"],
    // },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          sequence: { groupOrder: 1 },
          environment: "jsdom",
          setupFiles: ["./vitest-setup.unit.ts"],
          include: ["src/**/*.{test,spec}.{ts,tsx}"],
          // *.touch.test.tsx needs a real device context — see the `touch`
          // project below. jsdom has no layout and no media queries, so running
          // them here would only ever produce false passes.
          exclude: [
            "**/node_modules/**",
            "**/dist/**",
            "src/**/*.touch.test.{ts,tsx}",
            "src/**/*.browser.test.{ts,tsx}",
          ],
        },
      },
      {
        // Real browser INPUT, not synthetic DOM events. `storybook/test` and
        // `@testing-library/user-event` both dispatch events straight at the
        // DOM, so a story cannot tell whether the browser's own key delivery
        // reaches the page — which is exactly the gap that matters for Escape
        // routing. Vitest's browser `userEvent` goes through Playwright/CDP.
        extends: true,
        plugins: [tailwindcss()],
        test: {
          name: "browser",
          // Run before storybook, never alongside it. Every `userEvent` call is
          // a Playwright action driven from vitest's main process — a dozen or
          // more CDP round trips, each waiting on that one event loop — and
          // storybook's Vite server saturates it for most of its run. Under
          // that load a single hover took 13s while the page itself stayed
          // responsive (two rAFs in ~10ms), so the draggable-block test blew
          // its 15s budget before reaching the menu. Tests that only read the
          // DOM were unaffected; only real input queues behind storybook.
          sequence: { groupOrder: 0 },
          // One file at a time. Files otherwise run side by side as iframes of
          // one page, and a real key press goes to whichever iframe holds focus:
          // a sibling test clicking or focusing its own editor took the ⌘K
          // meant for link-shortcut, which then saw the key never arrive.
          fileParallelism: false,
          include: ["src/**/*.browser.test.{ts,tsx}"],
          setupFiles: ["./vitest-setup.touch.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // Capability media queries (`pointer`, `any-pointer`, `hover`) describe
        // the DEVICE, so they can only be exercised by a browser context that
        // was created as one. Chromium flips `any-pointer` to coarse from
        // `hasTouch` alone — `isMobile` is not needed.
        extends: true,
        plugins: [tailwindcss()],
        test: {
          name: "touch",
          // Real input too — see the `browser` project.
          sequence: { groupOrder: 0 },
          include: ["src/**/*.touch.test.{ts,tsx}"],
          setupFiles: ["./vitest-setup.touch.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ contextOptions: { hasTouch: true } }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        extends: true,
        // Don't extend root config to avoid inheriting include pattern
        // Storybook 8.5.0+ uses stories field from Storybook config instead
        plugins: [
          // tailwindcss(),

          // The plugin will run tests for the stories defined in your Storybook config
          // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
          storybookTest({
            configDir: path.join(dirname, ".storybook"),
            storybookScript: "pnpm storybook --no-open",
          }),
        ],
        test: {
          name: "storybook",
          sequence: { groupOrder: 1 },
          // globals: true,
          // No include - Storybook 8.5.0+ uses stories field from Storybook config
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [
              {
                browser: "chromium",
              },
            ],
          },
        },
      },
    ],
  },
});
