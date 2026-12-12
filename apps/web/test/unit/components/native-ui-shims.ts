/**
 * jsdom implements neither `<dialog>.showModal()` nor the Popover API. These shims model the parts
 * the components rely on (open state, Escape, light dismiss, popovertarget, toggle events, focus
 * return) so unit tests exercise the components' own logic. Real-browser behaviour is covered by
 * the Playwright journeys.
 */

const openPopovers = new Set<HTMLElement>();
const invokers = new WeakMap<HTMLElement, HTMLElement>();

function toggleEvent(type: 'beforetoggle' | 'toggle', oldState: string, newState: string) {
  const e = new Event(type, { cancelable: type === 'beforetoggle' });
  Object.assign(e, { oldState, newState });
  return e;
}

function show(el: HTMLElement, invoker?: HTMLElement) {
  if (openPopovers.has(el)) return;
  el.dispatchEvent(toggleEvent('beforetoggle', 'closed', 'open'));
  if (el.getAttribute('popover') !== 'manual') {
    for (const other of [...openPopovers])
      if (other.getAttribute('popover') !== 'manual') hide(other);
  }
  openPopovers.add(el);
  el.setAttribute('data-shim-popover-open', '');
  // The spec restores focus to the element focused when the popover was shown.
  const previous = invoker ?? (document.activeElement as HTMLElement | null);
  if (previous) invokers.set(el, previous);
  el.dispatchEvent(toggleEvent('toggle', 'closed', 'open'));
}

function hide(el: HTMLElement) {
  if (!openPopovers.has(el)) return;
  el.dispatchEvent(toggleEvent('beforetoggle', 'open', 'closed'));
  openPopovers.delete(el);
  el.removeAttribute('data-shim-popover-open');
  const invoker = invokers.get(el);
  if (invoker && el.contains(document.activeElement)) invoker.focus();
  el.dispatchEvent(toggleEvent('toggle', 'open', 'closed'));
}

export function isPopoverOpen(el: Element | null): boolean {
  return !!el && openPopovers.has(el as HTMLElement);
}

let installed = false;

export function installNativeUiShims() {
  if (installed) return;
  installed = true;

  // jsdom's UA sheet hides [popover]:not(:popover-open), and :popover-open never matches there.
  const style = document.createElement('style');
  style.textContent = '[popover][data-shim-popover-open] { display: block !important; }';
  document.head.append(style);

  const D = HTMLDialogElement.prototype as HTMLDialogElement & { __modal?: boolean };
  D.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
    (this as typeof D).__modal = true;
    const first = this.querySelector<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    first?.focus();
  };
  D.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    (this as typeof D).__modal = false;
    this.dispatchEvent(new Event('close'));
  };

  const H = HTMLElement.prototype;
  H.showPopover = function (this: HTMLElement) {
    show(this);
  };
  H.hidePopover = function (this: HTMLElement) {
    hide(this);
  };
  H.togglePopover = function (this: HTMLElement) {
    if (openPopovers.has(this)) hide(this);
    else show(this);
    return openPopovers.has(this);
  };

  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    const invoker = target.closest<HTMLButtonElement>('button[popovertarget]');
    if (invoker) {
      const pop = document.getElementById(invoker.getAttribute('popovertarget')!);
      if (pop) {
        if (openPopovers.has(pop)) hide(pop);
        else show(pop, invoker);
      }
      return;
    }
    for (const p of [...openPopovers]) {
      if (p.getAttribute('popover') !== 'manual' && !p.contains(target)) hide(p);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const dialogs = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter(
      (d) => (d as typeof D).__modal,
    );
    const top = dialogs.at(-1);
    const autos = [...openPopovers].filter((p) => p.getAttribute('popover') !== 'manual');
    if (autos.length) {
      hide(autos.at(-1)!);
      return;
    }
    if (top) {
      const cancel = new Event('cancel', { cancelable: true });
      top.dispatchEvent(cancel);
      if (!cancel.defaultPrevented) top.close();
    }
  });
}

export function resetNativeUiShims() {
  for (const p of openPopovers) p.removeAttribute('data-shim-popover-open');
  openPopovers.clear();
}
