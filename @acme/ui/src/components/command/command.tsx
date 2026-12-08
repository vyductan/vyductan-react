import type { XOR } from "ts-xor";
import { useMergedState } from "@rc-component/util";

import { tagColors } from "@acme/ui/components/tag";
import { cn } from "@acme/ui/lib/utils";

import type {
  GroupOptionType,
  OptionType,
  SelectOption,
} from "../select/types";
import type { CommandRootProps as CommandRootProperties } from "./_components";
import { Icon } from "../../icons";
import {
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandRoot,
} from "./_components";
import { defaultEmpty, defaultPlaceholder } from "./config";

type ShadcnCommandProperties = React.ComponentProps<typeof CommandRoot>;

type CommandValueType = string | number;

type CommandSingleValue<TValue extends CommandValueType = string> = {
  mode?: "default";
  value?: TValue;
  defaultValue?: TValue;
  onChange?: (value?: TValue, option?: OptionType<TValue>) => void;
};
type CommandMultipleValue<TValue extends CommandValueType = string> = {
  mode: "multiple" | "tags";
  value?: TValue[];
  defaultValue?: TValue[];
  onChange?: (value: TValue[], options?: OptionType<TValue>[]) => void;
};

export type OwnCommandProps<TValue extends CommandValueType = string> = Omit<
  CommandRootProperties,
  "defaultValue" | "value" | "onChange"
> &
  (CommandSingleValue<TValue> | CommandMultipleValue<TValue>) & {
    /**
     * Options, or AntD-style groups of them (`{ label, options }`), which
     * render under their label as a heading. A run of plain options between
     * groups shares one unlabeled group.
     */
    options: SelectOption<TValue>[];

    empty?: React.ReactNode;
    placeholder?: string;

    onSearchChange?: (search: string) => void;
    /**
     * Control the search input value programmatically.
     * Useful when you want to render your own external input but still leverage cmdk filtering.
     */
    searchValue?: string;
    /**
     * Hide the internal CommandInput UI while keeping it in the DOM to drive filtering.
     */
    hideSearchInput?: boolean;

    groupClassName?: string;
    optionRender?: {
      checked?: boolean;
      icon?: (option: OptionType<TValue>) => React.ReactNode;
      label?: (option: OptionType<TValue>) => React.ReactNode;
    };
    /** Receives the options flattened: groups are not passed through. */
    optionsRender?: (options: OptionType<TValue>[]) => React.ReactNode;

    dropdownRender?: (originalNode: React.ReactNode) => React.ReactNode;
    dropdownFooter?: React.ReactNode;
  };

type CommandProperties<TValue extends CommandValueType = string> = XOR<
  OwnCommandProps<TValue>,
  ShadcnCommandProperties
>;

const isGroupOption = <TValue extends CommandValueType>(
  option: SelectOption<TValue>,
): option is GroupOptionType<TValue> =>
  "options" in option && Array.isArray(option.options);

/** Every option, groups opened up — for lookups by value. */
export const flattenOptions = <TValue extends CommandValueType>(
  options: SelectOption<TValue>[],
): OptionType<TValue>[] =>
  options.flatMap((option) =>
    isGroupOption(option) ? option.options : [option],
  );

/**
 * Consecutive plain options folded into one unlabeled section, each group its
 * own labeled one — the sections the panel renders, in order.
 */
const toSections = <TValue extends CommandValueType>(
  options: SelectOption<TValue>[],
): { label?: React.ReactNode; options: OptionType<TValue>[] }[] => {
  const sections: { label?: React.ReactNode; options: OptionType<TValue>[] }[] =
    [];
  for (const option of options) {
    if (isGroupOption(option)) {
      sections.push({ label: option.label, options: option.options });
      continue;
    }
    const last = sections.at(-1);
    if (last && last.label === undefined) last.options.push(option);
    else sections.push({ options: [option] });
  }
  return sections;
};

const Command = <TValue extends CommandValueType = string>(
  properties: CommandProperties<TValue>,
) => {
  const [value, setValue] = useMergedState(properties.defaultValue, {
    value: properties.value,
    onChange: (value) => {
      if ((mode === undefined || mode === "default") && !Array.isArray(value)) {
        const option = flatOptions.find((o) => o.value === value);
        onChange?.(option?.value, option);
        return;
      } else if (mode === "multiple" && Array.isArray(value)) {
        onChange?.(
          value,
          flatOptions.filter((o) => value.includes(o.value)),
        );
        return;
      }
    },
  });

  const isShadcnCommand = !properties.options;
  if (isShadcnCommand) {
    return (
      <CommandRoot
        {...properties}
        defaultValue={properties.defaultValue?.toString()}
        value={properties.value?.toString()}
        onChange={properties.onChange}
      />
    );
  }
  const {
    mode,
    options,
    defaultValue: _defaultValue,
    value: _value,
    empty,
    placeholder,
    onSearchChange,
    searchValue,
    hideSearchInput,

    groupClassName,
    optionRender,
    optionsRender,
    dropdownRender,
    onChange,

    filter,

    dropdownFooter,
  } = properties;
  const flatOptions = flattenOptions(options);
  // ======================= TAGS/MULTIPLE MODE =======================
  // const isDefault = !mode || mode === "default";
  // const isTags = mode === "tags";
  // const isMultiple = mode === "multiple" || isTags;

  const renderItem = (o: OptionType<TValue>) => (
    <CommandItem
      key={o.value.toString()}
      value={o.value.toString()}
      onSelect={() => {
        if (mode === "multiple" && Array.isArray(value)) {
          if (value.includes(o.value)) {
            setValue(value.filter((x) => x !== o.value));
          } else {
            setValue([...value, o.value]);
          }
        } else {
          setValue(o.value);
        }
        o.onSelect?.();
      }}
      checked={
        o.checked ??
        (Array.isArray(value) ? value.includes(o.value) : value === o.value)
      }
      className={cn(
        o.color ? tagColors[o.color] : "",
        o.color ? "hover:bg-current/10" : "",
        o.className,
      )}
    >
      {optionRender?.icon ? (
        <span className="mr-2 inline-flex shrink-0 items-center">
          {optionRender.icon(o)}
        </span>
      ) : (
        o.icon && <Icon icon={o.icon} />
      )}
      {optionRender?.label ? optionRender.label(o) : o.label}
    </CommandItem>
  );

  // A value outside the options is not listed — same as AntD (2025-02-24).
  const panel = (
    <CommandList>
      <CommandEmpty>{empty ?? defaultEmpty}</CommandEmpty>
      {optionsRender ? (
        <CommandGroup className={groupClassName}>
          {flatOptions.length > 0 && optionsRender(flatOptions)}
        </CommandGroup>
      ) : (
        // cmdk hides a group whose items all fail the search, heading
        // included, so a filtered list never shows an empty section.
        toSections(options).map((section, index) => (
          <CommandGroup
            key={index}
            heading={section.label}
            className={groupClassName}
          >
            {section.options.map((o) => renderItem(o))}
          </CommandGroup>
        ))
      )}
    </CommandList>
  );

  const PanelComp = dropdownRender ? dropdownRender(panel) : panel;

  return (
    <CommandRoot
      filter={filter}
      // AntD-like: on open, highlight the selected option instead of the
      // first one. cmdk scrolls its highlighted item into view on mount, so
      // this also brings a selection far down a long list into sight —
      // without it cmdk highlights the first item and scrolls to the top.
      defaultValue={
        !Array.isArray(value) && value !== undefined && value !== ""
          ? value.toString()
          : undefined
      }
    >
      {/* When hidden, wrap the whole input chrome (search icon + border) in
          sr-only so the row disappears but the input stays mounted to drive
          filtering. Applying sr-only to CommandInput's className only hides the
          inner <input>, leaving the icon/border row visible. */}
      {hideSearchInput ? (
        <div className="sr-only">
          <CommandInput
            placeholder={placeholder ?? defaultPlaceholder}
            onValueChange={onSearchChange}
            value={searchValue}
          />
        </div>
      ) : (
        <CommandInput
          placeholder={placeholder ?? defaultPlaceholder}
          onValueChange={onSearchChange}
          value={searchValue}
        />
      )}
      {PanelComp}
      {dropdownFooter && (
        <div data-slot="command-footer" className="border-t p-1">
          {dropdownFooter}
        </div>
      )}
    </CommandRoot>
  );
};

export type { CommandProperties as CommandProps };

export { Command };
