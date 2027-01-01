import { addDays, dayParts } from "../format";
import { inputClass } from "./ui";

type Props = {
  label: string;
  value: string;
  /** The first day of the row of shortcuts. */
  from: string;
  min?: string;
  max?: string;
  onChange: (date: string) => void;
};

/** One tap for the coming week, and a date field for any other day. */
export function DayPicker({ label, value, from, min, max, onChange }: Props) {
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div role="group" aria-label="Coming week" className="grid w-full max-w-xl grid-cols-7 gap-1.5 sm:gap-2">
        {Array.from({ length: 7 }, (_, i) => {
          const date = addDays(from, i);
          const { weekday, day, month } = dayParts(date);
          const chosen = date === value;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={chosen}
              onClick={() => onChange(date)}
              className={`rounded-lg border py-2 text-center text-sm leading-tight ${
                chosen ? "border-pitch bg-pitch text-white" : "border-line bg-white hover:border-pitch"
              }`}
            >
              {weekday} <strong className="block text-xl">{day}</strong> {month}
            </button>
          );
        })}
      </div>
      <div>
        <label htmlFor="date" className="mb-1 block font-medium">
          {label}
        </label>
        <input
          id="date"
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className={inputClass}
        />
      </div>
    </div>
  );
}
