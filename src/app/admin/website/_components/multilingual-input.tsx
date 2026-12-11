'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { SUPPORTED_LANGUAGES } from '@/lib/language-constants';

type MultilingualValue = string | Record<string, string> | undefined;

interface MultilingualInputProps {
  value: MultilingualValue;
  onChange: (value: Record<string, string>) => void;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  /** Inline mode: label + language tabs + input all on one row */
  inline?: boolean;
}

/**
 * The value as an object, keeping EVERY language it holds. A plain string is English, as before.
 *
 * This used to return `{ en, ro }` and nothing else, so the first keystroke in any field deleted
 * whatever other language it carried. In a map Firestore's merge happened to keep it; in an array
 * (house rules, photo captions, menu items, landing stays) the whole array is rewritten and it was
 * gone. A landing page in Russian would have lost its Russian to an edit of one Romanian word.
 */
function normalize(value: MultilingualValue): Record<string, string> {
  if (!value) return {};
  if (typeof value === 'string') return { en: value };
  return Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string'));
}

/**
 * The tabs to offer: the live site languages always, then any other language the value already
 * holds, so a language the editor wasn't built for is still visible and editable rather than hidden.
 */
export function tabsFor(value: MultilingualValue): string[] {
  const extra = Object.keys(normalize(value)).filter((lang) => !SUPPORTED_LANGUAGES.includes(lang)).sort();
  return [...SUPPORTED_LANGUAGES, ...extra];
}

/**
 * What one edit saves: the edited language replaced, every other language exactly as it was. A
 * language that was absent stays absent (it is not written as '', which blocked the fallback to
 * another language on the guest page).
 */
export function applyEdit(value: MultilingualValue, lang: string, text: string): Record<string, string> {
  return { ...normalize(value), [lang]: text };
}

export function MultilingualInput({
  value,
  onChange,
  label,
  placeholder,
  multiline = false,
  className,
  inline = false,
}: MultilingualInputProps) {
  const [activeTab, setActiveTab] = useState<string>('en');
  const normalized = normalize(value);

  const handleChange = (lang: string, text: string) => {
    onChange(applyEdit(value, lang, text));
  };

  // The orange dot flags a translation still to write. Never on English, as before.
  const isMissing = (lang: string) => lang !== 'en' && !normalized[lang];
  const InputComp = multiline ? Textarea : Input;

  const langSwitcher = (
    <div className="flex rounded-md border text-xs overflow-hidden shrink-0">
      {tabsFor(value).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => setActiveTab(lang)}
          className={cn(
            'px-2 py-0.5 transition-colors relative',
            activeTab === lang
              ? 'bg-primary text-primary-foreground'
              : 'hover:bg-muted'
          )}
        >
          {lang.toUpperCase()}
          {isMissing(lang) && activeTab !== lang && (
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-orange-400" />
          )}
        </button>
      ))}
    </div>
  );

  if (inline) {
    return (
      <div className={cn('flex items-center gap-2', className)}>
        {langSwitcher}
        <InputComp
          value={normalized[activeTab] || ''}
          onChange={(e) => handleChange(activeTab, e.target.value)}
          placeholder={placeholder || `${label} (${activeTab.toUpperCase()})`}
          rows={multiline ? 3 : undefined}
        />
      </div>
    );
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between">
        <Label className="text-sm">{label}</Label>
        {langSwitcher}
      </div>
      <InputComp
        value={normalized[activeTab] || ''}
        onChange={(e) => handleChange(activeTab, e.target.value)}
        placeholder={placeholder || `${label} (${activeTab.toUpperCase()})`}
        rows={multiline ? 3 : undefined}
      />
    </div>
  );
}
