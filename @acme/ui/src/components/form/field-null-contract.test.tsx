import "@testing-library/jest-dom/vitest";

import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { z } from "zod";

import { AutoComplete } from "@acme/ui/components/auto-complete";
import { Checkbox } from "@acme/ui/components/checkbox";
import { DatePicker } from "@acme/ui/components/date-picker";
import { Field } from "@acme/ui/components/field";
import { Input } from "@acme/ui/components/input";
import { RadioGroup } from "@acme/ui/components/radio";
import { Select } from "@acme/ui/components/select";
import { Switch } from "@acme/ui/components/switch";
import { Textarea } from "@acme/ui/components/textarea";

import { Form } from "./form";
import { useForm } from "./hooks/use-form";

globalThis.React = React;

globalThis.ResizeObserver ??= class ResizeObserver {
  observe() {
    return;
  }
  unobserve() {
    return;
  }
  disconnect() {
    return;
  }
};

Element.prototype.scrollIntoView ??= () => {
  return;
};

afterEach(cleanup);

const schema = z.object({
  value: z.any(),
});

function NullFieldHarness({
  defaultValue = null,
  valuePropName,
  children,
}: {
  defaultValue?: unknown;
  valuePropName?: string;
  children: React.ReactElement;
}) {
  const form = useForm({
    schema,
    defaultValues: { value: defaultValue },
    onSubmit: () => {
      return;
    },
  });

  return (
    <Form form={form} name="null-contract">
      <Field
        name="value"
        control={form.control}
        valuePropName={valuePropName}
        label="Contract Field"
      >
        {children}
      </Field>
    </Form>
  );
}

describe("Field undefined -> null contract across @acme/ui controls", () => {
  test("AutoComplete renders with null, selects, clears to null, and reopens without throwing", () => {
    render(
      <NullFieldHarness>
        <AutoComplete
          allowClear
          placeholder="Select parent"
          options={[
            { label: "Core", value: "core" },
            { label: "Web", value: "web" },
          ]}
        />
      </NullFieldHarness>,
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveTextContent("Select parent");

    fireEvent.click(trigger);
    expect(screen.getByText("Core")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Core"));
    expect(trigger).toHaveTextContent("Core");

    const clearButton = trigger.querySelector('[role="button"]');
    expect(clearButton).not.toBeNull();
    fireEvent.pointerDown(clearButton!);
    fireEvent.click(clearButton!);
    expect(trigger).toHaveTextContent("Select parent");

    fireEvent.click(trigger);
    expect(screen.getByText("Web")).toBeInTheDocument();
  });

  test("Select renders with null, selects an option, and clears to null without throwing", () => {
    render(
      <NullFieldHarness>
        <Select
          allowClear
          placeholder="Pick status"
          options={[
            { label: "Todo", value: "todo" },
            { label: "Done", value: "done" },
          ]}
        />
      </NullFieldHarness>,
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger).toHaveTextContent("Pick status");
    fireEvent.click(trigger);

    const todoOption = screen.getByRole("option", { name: "Todo" });
    expect(todoOption).toBeInTheDocument();
    fireEvent.click(todoOption);
    expect(trigger).toHaveTextContent("Todo");

    const clearButton = screen.getByRole("button", { name: /remove/i });
    fireEvent.pointerDown(clearButton);
    const updatedTrigger = screen.getByRole("combobox");
    expect(updatedTrigger).toHaveTextContent("Pick status");

    fireEvent.click(updatedTrigger);
    expect(screen.getByRole("option", { name: "Done" })).toBeInTheDocument();
  });

  test("Input renders with null, accepts text, and supports allowClear without throwing", () => {
    render(
      <NullFieldHarness>
        <Input allowClear placeholder="Type here" />
      </NullFieldHarness>,
    );

    const input = screen.getByPlaceholderText("Type here");
    expect(input).toHaveValue("");

    fireEvent.change(input, { target: { value: "hello" } });
    expect(input).toHaveValue("hello");

    const clearButton = document.querySelector('[aria-label="Clear"]');
    if (clearButton) {
      fireEvent.click(clearButton);
      expect(input).toHaveValue("");
    }
  });

  test("Textarea renders with null and accepts input without throwing", () => {
    render(
      <NullFieldHarness>
        <Textarea placeholder="Notes" />
      </NullFieldHarness>,
    );

    const textarea = screen.getByPlaceholderText("Notes");
    expect(textarea).toHaveValue("");

    fireEvent.change(textarea, { target: { value: "line 1" } });
    expect(textarea).toHaveValue("line 1");
  });

  test("DatePicker renders cleanly with null value without throwing", () => {
    render(
      <NullFieldHarness>
        <DatePicker allowClear placeholder="Pick date" />
      </NullFieldHarness>,
    );

    const input = screen.getByPlaceholderText("Pick date");
    expect(input).toHaveValue("");
  });

  test("Checkbox handles null initial value and toggles cleanly", () => {
    render(
      <NullFieldHarness valuePropName="checked">
        <Checkbox>Enabled</Checkbox>
      </NullFieldHarness>,
    );

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  test("Switch handles null initial value and toggles cleanly", () => {
    render(
      <NullFieldHarness valuePropName="checked">
        <Switch aria-label="Toggle switch" />
      </NullFieldHarness>,
    );

    const toggle = screen.getByRole("switch", { name: "Toggle switch" });
    expect(toggle).not.toBeChecked();

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
  });

  test("RadioGroup handles null initial value and selects option cleanly", () => {
    render(
      <NullFieldHarness>
        <RadioGroup
          options={[
            { label: "Alpha", value: "a" },
            { label: "Beta", value: "b" },
          ]}
        />
      </NullFieldHarness>,
    );

    const alpha = screen.getByRole("radio", { name: "Alpha" });
    expect(alpha).not.toBeChecked();

    fireEvent.click(alpha);
    expect(alpha).toBeChecked();
  });
});
