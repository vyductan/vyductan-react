"use client";

import * as React from "react";
import { useMergedState } from "@rc-component/util";

import { tagColors } from "@acme/ui/components/tag";
import { Icon } from "@acme/ui/icons";
import { cn } from "@acme/ui/lib/utils";

import type { AnyObject } from "../_util/type";
import type { CommandProps as CommandProperties } from "../command";
import type { SizeType } from "../config-provider/size-context";
import type { PopoverContentProps as PopoverContentProperties } from "../popover";
import type { OptionType, SelectOption } from "../select/types";
import { Button, LoadingIcon } from "../button";
import { Command, flattenOptions } from "../command";
import { Input } from "../input";
import { inputSizeVariants } from "../input/variants";
import { Popover } from "../popover";

type AutoCompleteValueType = string | number;
export type AutoCompleteProps<
  TValue extends AutoCompleteValueType = string,
  TRecord extends AnyObject = AnyObject,
> = Pick<PopoverContentProperties, "onFocusOutside"> &
  Pick<
    CommandProperties<TValue>,
    | "filter"
    | "placeholder"
    | "empty"
    | "groupClassName"
    | "optionRender"
    | "optionsRender"
    | "dropdownRender"
    | "dropdownFooter"
  > & {
    mode?: "combobox" | "input";
    value?: TValue;
    defaultValue?: TValue;
    onChange?: (value?: TValue, option?: OptionType<TValue, TRecord>) => void;
    /**
     * Options, or AntD-style groups of them (`{ label, options }`). Two
     * alternatives rather than one SelectOption array so a plain list still
     * infers TRecord from all of its options, not just the first.
     */
    options: OptionType<TValue, TRecord>[] | SelectOption<TValue>[];
    optionsToSearch?: { value: string; label: string }[];
    optionLabelProp?: string;

    style?: React.CSSProperties;
    className?: string;
    size?: SizeType;
    disabled?: boolean;

    open?: boolean;
    onOpenChange?: (open: boolean) => void;

    allowClear?: boolean;
    loading?: boolean;

    searchPlaceholder?: string;
    onSearchChange?: (search: string) => void;
  };

const AutoComplete = <
  TValue extends AutoCompleteValueType = string,
  TRecord extends AnyObject = AnyObject,
>({
  mode = "combobox",
  defaultValue: defaultValueProperty,
  value: valueProperty,
  options,
  optionsToSearch,
  optionLabelProp,
  optionRender,

  style,
  className,
  size,
  disabled,
  open: openProperty,
  onOpenChange,

  filter: filterProperty,

  placeholder,

  allowClear,
  loading,

  onChange,

  searchPlaceholder,
  onSearchChange,

  // Popover
  onFocusOutside,
  ...properties
}: AutoCompleteProps<TValue, TRecord>) => {
  // Lookups by value see through groups; only the panel renders them.
  const flatOptions = flattenOptions(options) as OptionType<TValue, TRecord>[];
  /* Filter Detault*/
  const filter =
    filterProperty ??
    ((value, search, _) => {
      const label = (optionsToSearch ?? flatOptions)
        .find((item) => String(item.value) === String(value))
        ?.label?.toString();
      if (
        label &&
        removeTones(label.toLowerCase()).includes(
          removeTones(search.toLowerCase()),
        )
      ) {
        return 1;
      }
      return 0;
    });

  const [open, setOpen] = useMergedState(false, {
    value: openProperty,
    onChange: onOpenChange,
  });
  const [value, setValue] = useMergedState(defaultValueProperty, {
    value: valueProperty,
    onChange: (value) => {
      onChange?.(
        value,
        flatOptions.find((o) => o.value === value),
      );
      setOpen(false);
      if (mode === "input") {
        // When a value is selected, reflect its label into the input text
        const o = flatOptions.find((o) => o.value === value);
        if (o) {
          setSearch(String(getOptionLabel(o)));
        } else {
          setSearch("");
        }
      }
    },
  });

  const [search, setSearch] = React.useState<string>("");
  // Wraps the input in "input" mode; used as the Popover anchor. Interactions
  // inside it must not dismiss the panel (see onInteractOutside below).
  const inputWrapperRef = React.useRef<HTMLDivElement>(null);
  const selectedOption = flatOptions.find((option) => option.value === value);
  const selectedTagColor = tagColors[selectedOption?.color ?? ""];
  const selectedHoverTagColor =
    "hover:" + selectedTagColor?.slice(0, selectedTagColor?.indexOf(" "));

  const getOptionLabel = (option: OptionType<TValue, TRecord>) => {
    if (optionLabelProp && option[optionLabelProp as keyof typeof option]) {
      return option[optionLabelProp as keyof typeof option];
    }
    return option.label as string;
  };

  const buttonText = (() => {
    if (!value) {
      return placeholder ? (
        <span className="truncate">{placeholder}</span>
      ) : (
        <span className="opacity-0"></span>
      );
    }

    if (!selectedOption) {
      return <span className="truncate">{value}</span>;
    }

    const label = optionRender?.label
      ? optionRender.label(selectedOption)
      : getOptionLabel(selectedOption);

    return (
      <span className="flex min-w-0 items-center">
        {optionRender?.icon ? (
          <span className="mr-2 inline-flex shrink-0 items-center">
            {optionRender.icon(selectedOption)}
          </span>
        ) : (
          selectedOption.icon && <Icon icon={selectedOption.icon} />
        )}
        <span className="truncate">{label}</span>
      </span>
    );
  })();

  const gatedSetOpen = (next: boolean) => {
    // Prevent redundant state updates to avoid feedback loops with Popover
    if (next === open) return;
    if (mode === "input") {
      if (next) {
        setOpen(true);
        return;
      }
      // Close request
      setOpen(false);
      return;
    }
    setOpen(next);
  };

  const renderContent = (
    <Command
      mode="default"
      placeholder={searchPlaceholder}
      options={options}
      value={value}
      onChange={(v) => setValue(v)}
      filter={filter}
      onSearchChange={mode === "input" ? undefined : onSearchChange}
      optionRender={optionRender}
      {...properties}
      // Input mode: drive filtering by external input
      {...(mode === "input"
        ? { searchValue: search, hideSearchInput: true }
        : {})}
    />
  );

  if (mode === "input") {
    // Input trigger mode
    const selectFirstIfSingle = () => {
      const matches = flatOptions.filter(
        (o) => filter(o.value.toString(), search) > 0,
      );
      if (matches.length === 1) {
        const only = matches[0];
        if (only) {
          setValue(only.value);
        }
        // search will be synced in setValue onChange above
      }
    };

    return (
      <Popover
        trigger="focus"
        open={open}
        onOpenChange={gatedSetOpen}
        placement="bottomLeft"
        className={cn("p-0", "w-full min-w-(--radix-popover-trigger-width)")}
        arrow={false}
        content={renderContent}
        // Keep focus in the Input when the panel opens (Radix would steal it)
        onOpenAutoFocus={(e) => e.preventDefault()}
        // Close on real outside interaction only. Since the input is the anchor
        // (not a Radix trigger), clicking it counts as "outside the content";
        // skip those so clicking the input keeps the panel open (AntD-like).
        onInteractOutside={(e) => {
          const target = e.detail.originalEvent.target as Node | null;
          if (target && inputWrapperRef.current?.contains(target)) {
            e.preventDefault();
            return;
          }
          setOpen(false);
        }}
        onFocusOutside={onFocusOutside}
      >
        <div ref={inputWrapperRef} style={style}>
          <Input
            size={size}
            disabled={disabled}
            value={search}
            onChange={(e) => {
              const next = e.target.value;
              setSearch(next);
              onSearchChange?.(next);
              if (!open) {
                setOpen(true);
              }
            }}
            onFocus={() => {
              if (!open) {
                setOpen(true);
              }
            }}
            onPressEnter={() => {
              if (search.trim().length === 0) return;
              selectFirstIfSingle();
            }}
            placeholder={placeholder}
            allowClear={allowClear}
            onClear={() => {
              setValue(undefined);
              setOpen(false);
            }}
            suffix={
              loading ? (
                <LoadingIcon className={cn("z-10 size-3.5")} />
              ) : undefined
            }
            className={className}
          />
        </div>
      </Popover>
    );
  }

  // Default combobox trigger
  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={gatedSetOpen}
      placement="bottomLeft"
      className={cn(
        "p-0",
        //w-(--radix-popover-trigger-width)
        // own
        "w-full min-w-(--radix-popover-trigger-width)", // make same select width
      )}
      arrow={false}
      content={renderContent}
      onFocusOutside={onFocusOutside}
    >
      <Button
        variant="outlined"
        role="combobox"
        aria-expanded={open}
        size={size}
        disabled={disabled}
        className={cn(
          "group",
          "w-full justify-between font-normal",
          // own
          "bg-transparent text-start text-sm whitespace-normal hover:border-primary hover:bg-transparent",
          "focus:border-primary-500 focus:ring-primary-500/20 focus-visible:border-primary-500 focus-visible:ring-primary-500/20",
          open && "border-primary-500 ring-[3px] ring-primary-500/20",
          !value && "text-muted-foreground hover:text-muted-foreground",
          selectedTagColor,
          selectedHoverTagColor,
          inputSizeVariants({ size }),
          className,
        )}
      >
        <span
          data-slot="select-selection-item"
          className="flex min-w-0 flex-1 items-center truncate"
        >
          {buttonText}
        </span>

        <Icon
          icon="icon-[lucide--chevrons-up-down]"
          className={cn(
            "size-4 shrink-0 opacity-50",
            !buttonText && "ml-auto",
            allowClear &&
              value &&
              "transition-opacity duration-300 group-hover:opacity-0",
            loading && "opacity-0",
          )}
        />
        {allowClear && (
          <Icon
            role="button"
            icon="icon-[ant-design--close-circle-filled]"
            className={cn(
              "size-3.5",
              "z-10",
              "absolute right-3",
              "opacity-0 transition-opacity duration-300",
              // When no value, make the clear icon non-interactive so it doesn't block arrow clicks
              !value && "pointer-events-none",
              value && "group-hover:opacity-30",
              value && "hover:opacity-50",
            )}
            onPointerDown={(e) => {
              if (!value) return; // don't intercept when nothing to clear
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              if (!value) return; // don't intercept when nothing to clear
              e.preventDefault();
              e.stopPropagation();
              setValue(undefined);
            }}
          />
        )}
        {loading && (
          <LoadingIcon className={cn("absolute right-3 z-10 size-3.5")} />
        )}
      </Button>
    </Popover>
  );
};

export { AutoComplete };

/**
 * Strips diacritics. d with stroke (U+0111/U+0110) is a letter of its own,
 * not d plus a mark, so NFD leaves it and it is mapped by hand.
 */
export function removeTones(string_: string): string {
  return string_
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F]/g, "")
    .replaceAll("\u0111", "d")
    .replaceAll("\u0110", "D");
}
