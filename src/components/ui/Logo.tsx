import { cn } from '@/src/lib/utils';

interface LogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Logo({ className, showWordmark = true, size = 'md' }: LogoProps) {
  const boxSize = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  return (
    <div className={cn('inline-flex items-center gap-2.5 shrink-0 select-none', className)}>
      <div
        className={cn(
          boxSize,
          'flex items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600 shrink-0'
        )}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-[62%] w-[62%]" fill="none">
          <path
            d="M5 4.5H13.25C16.4256 4.5 19 7.07436 19 10.25C19 13.4256 16.4256 16 13.25 16H9.5V19.5H5V4.5Z"
            fill="currentColor"
          />
          <rect x="9.5" y="8.25" width="4.2" height="4" rx="1" className="fill-blue-400 dark:fill-slate-950" />
        </svg>
      </div>
      {showWordmark && (
        <span
          className={cn(
            textSize,
            'font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap'
          )}
        >
          PITECH AI
        </span>
      )}
    </div>
  );
}
