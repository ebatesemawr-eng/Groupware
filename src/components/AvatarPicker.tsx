import { useState } from 'react';
import { Check, Link2, RotateCcw, Sparkles, UserRound } from 'lucide-react';
import { Avatar } from './Avatar.tsx';

export interface AvatarPreset {
  id: string;
  label: string;
  url: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'sky-scholar', label: 'Sky Scholar', url: '/avatars/sky-scholar.svg' },
  { id: 'emerald-mentor', label: 'Emerald Mentor', url: '/avatars/emerald-mentor.svg' },
  { id: 'indigo-horizon', label: 'Indigo Horizon', url: '/avatars/indigo-horizon.svg' },
  { id: 'amber-glasses', label: 'Amber Glasses', url: '/avatars/amber-glasses.svg' },
  { id: 'rose-prism', label: 'Rose Prism', url: '/avatars/rose-prism.svg' },
  { id: 'slate-cap', label: 'Graduation Cap', url: '/avatars/slate-cap.svg' },
  { id: 'cyan-bot', label: 'Cyan Bot', url: '/avatars/cyan-bot.svg' },
  { id: 'lime-leaf', label: 'Lime Leaf', url: '/avatars/lime-leaf.svg' },
  { id: 'violet-fellow', label: 'Violet Fellow', url: '/avatars/violet-fellow.svg' },
  { id: 'cobalt-orbit', label: 'Cobalt Orbit', url: '/avatars/cobalt-orbit.svg' },
  { id: 'teal-notebook', label: 'Teal Notebook', url: '/avatars/teal-notebook.svg' },
  { id: 'sunset-spark', label: 'Sunset Spark', url: '/avatars/sunset-spark.svg' },
];

interface AvatarPickerProps {
  name: string;
  value: string;
  onChange: (nextUrl: string) => void;
  googlePhotoUrl?: string | null;
  accent?: 'sky' | 'emerald';
  compact?: boolean;
}

export function AvatarPicker({
  name,
  value,
  onChange,
  googlePhotoUrl,
  accent = 'emerald',
  compact = false,
}: AvatarPickerProps) {
  const isCustomUrl =
    Boolean(value.trim()) &&
    !AVATAR_PRESETS.some((p) => p.url === value.trim()) &&
    value.trim() !== (googlePhotoUrl || '').trim();

  const [showUrlInput, setShowUrlInput] = useState(isCustomUrl);

  const ringClass =
    accent === 'sky'
      ? 'ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-offset-[#141416]'
      : 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-[#141416]';

  const activeChipClass =
    accent === 'sky'
      ? 'border-sky-500/60 bg-sky-500/10 text-sky-700 dark:text-sky-300'
      : 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';

  const badgeBgClass = accent === 'sky' ? 'bg-sky-500 text-slate-950' : 'bg-emerald-500 text-slate-950';

  return (
    <div className="space-y-3">
      {/* Preview + quick actions */}
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={name || 'User'} src={value.trim() || undefined} size="lg" />
        <div className="min-w-0 flex-1 flex flex-wrap gap-2">
          {googlePhotoUrl && (
            <button
              type="button"
              onClick={() => {
                onChange(googlePhotoUrl);
                setShowUrlInput(false);
              }}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-transform active:scale-[0.97] touch-manipulation cursor-pointer ${
                value.trim() === googlePhotoUrl.trim()
                  ? activeChipClass
                  : 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Google photo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onChange('');
              setShowUrlInput(false);
            }}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-transform active:scale-[0.97] touch-manipulation cursor-pointer ${
              !value.trim()
                ? activeChipClass
                : 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]'
            }`}
          >
            <UserRound className="w-3.5 h-3.5" aria-hidden="true" />
            Use initials
          </button>
          <button
            type="button"
            onClick={() => setShowUrlInput((prev) => !prev)}
            aria-expanded={showUrlInput}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-transform active:scale-[0.97] touch-manipulation cursor-pointer ${
              showUrlInput || isCustomUrl
                ? activeChipClass
                : 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            Image URL
          </button>
        </div>
      </div>

      {/* Preset avatar grid */}
      <div>
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          Choose an avatar
        </p>
        <div
          className={`grid gap-2.5 ${
            compact ? 'grid-cols-6' : 'grid-cols-4 sm:grid-cols-6'
          }`}
        >
          {AVATAR_PRESETS.map((preset) => {
            const selected = value.trim() === preset.url;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onChange(preset.url);
                  setShowUrlInput(false);
                }}
                aria-label={`Select ${preset.label} avatar`}
                aria-pressed={selected}
                title={preset.label}
                className={`relative aspect-square w-full max-w-[52px] mx-auto rounded-full overflow-visible transition-transform duration-150 hover:scale-105 active:scale-95 touch-manipulation cursor-pointer focus:outline-none ${
                  selected ? ringClass : 'ring-1 ring-slate-200 dark:ring-[#2a2a2d] hover:ring-slate-400 dark:hover:ring-slate-500'
                }`}
              >
                <img
                  src={preset.url}
                  alt={preset.label}
                  className="w-full h-full rounded-full object-cover block"
                />
                {selected && (
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center shadow ${badgeBgClass}`}
                    aria-hidden="true"
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional custom URL input */}
      {showUrlInput && (
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Custom Image URL <span className="font-normal">(https://...)</span>
          </label>
          <input
            type="url"
            value={value.startsWith('/avatars/') ? '' : value}
            onChange={(e) => onChange(e.target.value)}
            maxLength={500}
            placeholder="https://images.unsplash.com/photo-..."
            className={`w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
              accent === 'sky' ? 'focus:border-sky-500' : 'focus:border-emerald-500'
            }`}
          />
        </div>
      )}
    </div>
  );
}
