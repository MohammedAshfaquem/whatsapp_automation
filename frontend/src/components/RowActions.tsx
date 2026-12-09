import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, type LucideIcon } from 'lucide-react';
import '../pages/platform-tenants.css';

interface RowAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'warning' | 'positive';
}

interface RowActionsProps {
  name: string;
  actions: RowAction[];
}

export function RowActions({ name, actions }: RowActionsProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function closeAndRestoreFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const menu = panel.current;
    const bounds = menu.getBoundingClientRect();
    const gap = 6;
    const top = anchor.bottom + gap + bounds.height < window.innerHeight - gap
      ? anchor.bottom + gap
      : Math.max(gap, anchor.top - bounds.height - gap);
    menu.style.top = `${top}px`;
    menu.style.left = `${Math.max(gap, Math.min(anchor.right - bounds.width, window.innerWidth - bounds.width - gap))}px`;
    menu.querySelector('button')?.focus();

    const dismiss = () => setOpen(false);
    const dismissOnOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!trigger.current?.contains(event.target) && !menu.contains(event.target)) dismiss();
    };
    window.addEventListener('pointerdown', dismissOnOutside);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', dismissOnOutside);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="tenant-actions-trigger"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <MoreVertical size={19} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          id={id}
          ref={panel}
          className="tenant-actions-menu"
          data-theme={trigger.current?.closest('[data-theme]')?.getAttribute('data-theme')}
          role="menu"
          aria-label={`Actions for ${name}`}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              closeAndRestoreFocus();
            } else if (event.key === 'Tab') {
              closeAndRestoreFocus();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
              const current = items.findIndex(item => item === document.activeElement);
              const direction = event.key === 'ArrowDown' ? 1 : -1;
              items[(current + direction + items.length) % items.length]?.focus();
            }
          }}
        >
          {actions.map(({ label, icon: Icon, onSelect, disabled, tone }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              className={tone ? `is-${tone}` : undefined}
              disabled={disabled}
              onClick={() => { closeAndRestoreFocus(); onSelect(); }}
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
