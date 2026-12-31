import { Calendar, Clock, X } from 'lucide-react';
import { joinDeadlineParts, splitDeadlineParts } from '../../lib/taskQuestionService.ts';

interface SmartDeadlinePickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
}

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function SmartDeadlinePicker({
  value,
  onChange,
  label = 'Due Date & Time',
}: SmartDeadlinePickerProps) {
  const { date, time } = splitDeadlineParts(value);

  const applyPreset = (daysOffset: number) => {
    const target = new Date();
    target.setDate(target.getDate() + daysOffset);
    onChange(joinDeadlineParts(toLocalDateStr(target), time || '23:59'));
  };

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) {
      onChange('');
      return;
    }
    onChange(joinDeadlineParts(nextDate, time || '23:59'));
  };

  const handleTimeChange = (nextTime: string) => {
    if (!date) {
      const today = toLocalDateStr(new Date());
      onChange(joinDeadlineParts(today, nextTime || '23:59'));
      return;
    }
    onChange(joinDeadlineParts(date, nextTime || '23:59'));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
          {label}
        </label>
        {date && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-500 cursor-pointer"
          >
            <X className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-7 relative">
          <Calendar
            className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="date"
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            onClick={(e) => {
              const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
              el.showPicker?.();
            }}
            className="w-full pl-9 pr-3 py-2 text-base sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
          />
        </div>
        <div className="sm:col-span-5 relative">
          <Clock
            className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => handleTimeChange(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-base sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => applyPreset(0)}
          className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
        >
          Tonight 11:59 PM
        </button>
        <button
          type="button"
          onClick={() => applyPreset(1)}
          className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => applyPreset(7)}
          className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
        >
          Next Week
        </button>
        <span className="text-[11px] text-slate-400 ml-1">
          Defaults to 11:59 PM (end of day)
        </span>
      </div>
    </div>
  );
}
