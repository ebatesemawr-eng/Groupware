import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDeadlineDisplay,
  joinDeadlineParts,
  splitDeadlineParts,
} from '../../lib/taskQuestionService.ts';

interface SmartDeadlinePickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getTodayStart(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function isDeadlineInPast(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(trimmed);
  if (!match) return false;
  const [, y, m, d, hh, mm] = match;
  const target = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    hh ? Number(hh) : 23,
    mm ? Number(mm) : 59,
    59,
    999,
  );
  return target.getTime() < Date.now();
}

export function SmartDeadlinePicker({
  value,
  onChange,
  label = 'Due Date & Time',
}: SmartDeadlinePickerProps) {
  const { date, time } = splitDeadlineParts(value);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const today = useMemo(() => getTodayStart(), []);
  const todayStr = useMemo(() => toLocalDateStr(today), [today]);

  const [viewYear, setViewYear] = useState<number>(() => {
    if (date) return Number(date.slice(0, 4)) || today.getFullYear();
    return today.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    if (date) return (Number(date.slice(5, 7)) || today.getMonth() + 1) - 1;
    return today.getMonth();
  });

  useEffect(() => {
    if (!open) return;
    if (date) {
      const y = Number(date.slice(0, 4));
      const m = Number(date.slice(5, 7));
      if (y && m) {
        setViewYear(y);
        setViewMonth(m - 1);
      }
    } else {
      setViewYear(today.getFullYear());
      setViewMonth(today.getMonth());
    }
  }, [open, date, today]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const canGoPrevMonth =
    viewYear > today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth > today.getMonth());

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; dateStr: string; isPast: boolean } | null> = [];
    for (let i = 0; i < firstDay; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const cellDate = new Date(viewYear, viewMonth, day);
      const dateStr = toLocalDateStr(cellDate);
      cells.push({
        day,
        dateStr,
        isPast: cellDate.getTime() < today.getTime(),
      });
    }
    return cells;
  }, [viewYear, viewMonth, today]);

  const applyPreset = (daysOffset: number) => {
    const target = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysOffset);
    onChange(joinDeadlineParts(toLocalDateStr(target), time || '23:59'));
    setOpen(false);
  };

  const handlePickDay = (dateStr: string) => {
    onChange(joinDeadlineParts(dateStr, time || '23:59'));
    setOpen(false);
  };

  const handleTimeChange = (nextTime: string) => {
    const targetDate = date || todayStr;
    onChange(joinDeadlineParts(targetDate, nextTime || '23:59'));
  };

  const pastWarning = value ? isDeadlineInPast(value) : false;

  return (
    <div ref={containerRef} className="space-y-2 relative">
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
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`sm:col-span-7 w-full pl-9 pr-3 py-2 text-left text-base sm:text-sm font-mono rounded-lg border bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none transition-colors relative cursor-pointer ${
            pastWarning
              ? 'border-rose-500'
              : open
                ? 'border-sky-500 ring-2 ring-sky-500/20'
                : 'border-slate-200 dark:border-[#2a2a2d] hover:border-sky-500/60'
          }`}
        >
          <Calendar
            className="w-3.5 h-3.5 text-sky-500 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <span className={date ? 'text-slate-900 dark:text-white' : 'text-slate-400'}>
            {date ? formatDeadlineDisplay(joinDeadlineParts(date, time || '23:59')).split(' · ')[0] : 'Pick date…'}
          </span>
        </button>

        <div className="sm:col-span-5 relative">
          <Clock
            className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => handleTimeChange(e.target.value)}
            className={`w-full pl-9 pr-3 py-2 text-base sm:text-sm font-mono rounded-lg border bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
              pastWarning
                ? 'border-rose-500 focus:border-rose-500'
                : 'border-slate-200 dark:border-[#2a2a2d] focus:border-sky-500'
            }`}
          />
        </div>
      </div>

      {/* Custom In-App Smart Calendar Popover (past dates disabled) */}
      {open && (
        <div className="absolute left-0 right-0 sm:right-auto sm:w-80 top-full mt-1.5 z-50 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] shadow-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!canGoPrevMonth}
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono uppercase text-slate-400">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} />;
              const isSelected = cell.dateStr === date;
              const isToday = cell.dateStr === todayStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={cell.isPast}
                  onClick={() => handlePickDay(cell.dateStr)}
                  className={`h-9 rounded-lg text-xs font-mono transition-colors ${
                    cell.isPast
                      ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                      : isSelected
                        ? 'bg-sky-500 text-slate-950 font-bold cursor-pointer'
                        : isToday
                          ? 'ring-1 ring-sky-500 text-sky-600 dark:text-sky-400 font-semibold hover:bg-sky-500/15 cursor-pointer'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] cursor-pointer'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#202023]">
            <button
              type="button"
              onClick={() => applyPreset(0)}
              className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:border-sky-500/60 cursor-pointer"
            >
              Tonight
            </button>
            <button
              type="button"
              onClick={() => applyPreset(1)}
              className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:border-sky-500/60 cursor-pointer"
            >
              Tomorrow
            </button>
            <button
              type="button"
              onClick={() => applyPreset(7)}
              className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:border-sky-500/60 cursor-pointer"
            >
              Next Week
            </button>
          </div>
        </div>
      )}

      {pastWarning ? (
        <p className="text-[11px] text-rose-500 font-medium">
          Deadline cannot be in the past. Choose today with a future time or a later date.
        </p>
      ) : (
        <p className="text-[11px] text-slate-400">
          Past dates are disabled · Default time is 11:59 PM (end of day).
        </p>
      )}
    </div>
  );
}
