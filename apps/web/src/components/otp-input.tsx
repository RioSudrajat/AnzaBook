import { Fragment, useState, type RefObject } from "react";
import { cn } from "cn";

type OtpInputProps = {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  length?: number;
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
};

/**
 * Single native `<input>` rendered visually as segmented digit slots so
 * autocomplete="one-time-code", copy-paste, backspace, and screen readers all
 * behave natively without split-box focus quirks.
 */
export function OtpInput({
  id,
  name = "otp",
  value,
  onChange,
  length = 6,
  invalid = false,
  disabled = false,
  describedBy,
  inputRef,
}: OtpInputProps) {
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <div
      className={cn(
        "relative flex w-full items-center justify-between gap-1.5 sm:gap-2",
        disabled && "opacity-55",
      )}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`[0-9]{${length}}`}
        maxLength={length}
        enterKeyHint="done"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="none"
        required
        disabled={disabled}
        aria-invalid={invalid ? "true" : "false"}
        aria-describedby={describedBy}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          onChange(event.target.value.replace(/\D/g, "").slice(0, length));
        }}
        className="peer absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-center font-mono text-base tracking-[1em] text-transparent caret-transparent outline-none selection:bg-transparent selection:text-transparent disabled:cursor-not-allowed"
      />

      {Array.from({ length }, (_, index) => {
        const digit = value[index] ?? "";
        const isActive = focused && !disabled && index === activeIndex;
        const isFilled = digit.length > 0;
        const showDash = length === 6 && index === 3;

        return (
          <Fragment key={index}>
            {showDash && (
              <span
                aria-hidden="true"
                className="h-0.5 w-2 shrink-0 rounded-full bg-[var(--color-rule)]"
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "flex h-[54px] flex-1 min-w-0 items-center justify-center rounded-[12px] border font-mono text-xl font-semibold tabular-nums transition-[border-color,background-color,box-shadow] duration-150 sm:h-[58px] sm:text-2xl",
                invalid
                  ? "border-destructive/65 bg-destructive/5 text-destructive"
                  : isActive
                    ? "border-[var(--color-focus)] bg-[var(--color-paper-2)] text-[var(--color-ink)] ring-[3px] ring-[var(--color-focus)]/20"
                    : isFilled
                      ? "border-[var(--color-ink)]/40 bg-[var(--color-paper-2)] text-[var(--color-ink)]"
                      : "border-[var(--color-rule)] bg-[var(--color-paper-3)]/55 text-[var(--color-muted)]",
              )}
            >
              {isFilled ? (
                digit
              ) : isActive ? (
                <span className="h-6 w-0.5 animate-pulse rounded-full bg-[var(--color-accent)] motion-reduce:animate-none" />
              ) : (
                <span className="size-1.5 rounded-full bg-[var(--color-rule)]" />
              )}
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}
