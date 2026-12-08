import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { AutoComplete } from "./auto-complete";

// Runs in the `browser` project: the scroll position depends on real layout
// (list max-height, item heights), which jsdom does not compute.
//
// AntD parity (rc-select): opening the dropdown scrolls the selected option
// into view and makes it the active (keyboard-highlighted) option.

const options = Array.from({ length: 40 }, (_, index) => ({
  value: `model-${index}`,
  label: `Model ${index}`,
}));

function getList() {
  const list = document.querySelector<HTMLElement>(
    '[data-slot="command-list"]',
  );
  if (!list) throw new Error("command list not rendered");
  return list;
}

describe("AutoComplete opening scroll", () => {
  afterEach(cleanup);

  test("selected option far down the list is visible when the panel opens", async () => {
    render(
      <div style={{ width: 240 }}>
        <AutoComplete aria-label="Model" value="model-30" options={options} />
      </div>,
    );

    await userEvent.click(screen.getByRole("combobox"));

    await waitFor(() => {
      const list = getList();
      const item = list.querySelector<HTMLElement>('[data-value="model-30"]');
      expect(item).not.toBeNull();
      const listRect = list.getBoundingClientRect();
      const itemRect = item!.getBoundingClientRect();
      expect(list.scrollTop).toBeGreaterThan(0);
      expect(itemRect.top).toBeGreaterThanOrEqual(listRect.top);
      expect(itemRect.bottom).toBeLessThanOrEqual(listRect.bottom);
      expect(item!.getAttribute("data-selected")).toBe("true");
    });
  });

  test("no selection keeps the list at the top", async () => {
    render(
      <div style={{ width: 240 }}>
        <AutoComplete aria-label="Model" options={options} />
      </div>,
    );

    await userEvent.click(screen.getByRole("combobox"));

    await waitFor(() => {
      expect(getList().scrollTop).toBe(0);
    });
  });
});
