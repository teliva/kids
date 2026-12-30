// Drill-down navigation over the group_options tree. Each row is one option of
// a group (GroupId); LinkToGroup points at the child group it opens, 0 = leaf.

const SWATCH_BASE = 'https://kits.kisp.com/swatch/';

const CHEVRON_RIGHT = '<path d="m9 18 6-6-6-6"></path>';
const ARROW_LEFT = '<path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path>';
const CHECK = '<path d="M20 6 9 17l-5-5"></path>';
const FILTER = '<path d="M3 6h18"></path><path d="M7 12h10"></path><path d="M10 18h4"></path>';
const ROTATE_CCW = '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path>';

// Option rows grouped by GroupId, keeping file order within each group
export function indexGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.GroupId)) groups.set(row.GroupId, []);
    groups.get(row.GroupId).push(row);
  }
  return groups;
}

export function swatchUrl(code) {
  return `${SWATCH_BASE}${code}-sm.jpg`;
}

// The code people know a swatch by: "kfi_1504/298-006(U)" → "298-006".
// Drops the catalog folder and the trailing "(U)"-style marker.
export function swatchCode(swatch) {
  if (!swatch) return '';
  return swatch.slice(swatch.lastIndexOf('/') + 1).replace(/\([^)]*\)$/, '');
}

// Swatch levels shorter than this get no filter; scanning beats typing there
const FILTER_MIN_SWATCHES = 24;

const isLeaf = (option) => option.LinkToGroup === 0;
const labelOf = (option) => option.op_enhanced_description || option.op_description;

function icon(paths, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  // Static path data only; never option text
  svg.innerHTML = paths;
  return svg;
}

function plainButton(className) {
  const button = document.createElement('kd-button');
  button.className = className;
  button.setAttribute('variant', 'neutral');
  button.setAttribute('appearance', 'plain');
  button.setAttribute('size', 'sm');
  return button;
}

// Small plain neutral kd-button with a leading icon
function navButton(className, label, iconPaths) {
  const button = plainButton(className);
  const buttonIcon = icon(iconPaths);
  buttonIcon.slot = 'icon';
  const buttonLabel = document.createElement('span');
  buttonLabel.slot = 'label';
  buttonLabel.textContent = label;
  button.append(buttonIcon, buttonLabel);
  return button;
}

// Same, icon only. The name rides in the icon slot: anything in the label slot
// would stop kd-button drawing the square icon-only shape.
function iconButton(className, label, iconPaths) {
  const button = plainButton(className);
  const slot = document.createElement('span');
  slot.slot = 'icon';
  slot.className = 'drill-icon';
  slot.append(icon(iconPaths), hiddenText(label));
  button.append(slot);
  return button;
}

function hiddenText(text) {
  const span = document.createElement('span');
  span.className = 'visually-hidden';
  span.textContent = text;
  return span;
}

/**
 * Renders a drill-down menu for one root group into `container`.
 *
 * Trail entries are `{ groupId, label, via, skipped }`: `via` is the option
 * that opened the level, `skipped` marks single-link groups passed through
 * automatically so Back never lands on a one-item screen.
 *
 * `next()`, if given, returns `{ label, open }` for the group to continue to,
 * or null; it backs the footer's Continue button.
 *
 * Fires `configurator-change` on `container` when a leaf is chosen.
 */
export class DrillDown {
  constructor(container, { groups, rootGroupId, rootLabel, onSelect, next }) {
    this.container = container;
    this.groups = groups;
    this.onSelect = onSelect;
    this.next = next;
    this.trail = [{ groupId: rootGroupId, label: rootLabel, via: null, skipped: false }];
    this.selection = null;
    this.rendered = false;

    this.el = document.createElement('div');
    this.el.className = 'drill';
    this.el.addEventListener('keydown', this.handleKeydown);
    this.el.addEventListener('kd-change', this.handleSwatchChange);

    // Levels swap in and out of `view`; the live region stays put, since one
    // added at the moment it changes is often not announced
    this.view = document.createElement('div');
    this.status = document.createElement('p');
    this.status.className = 'visually-hidden';
    this.status.setAttribute('aria-live', 'polite');
    this.el.append(this.view, this.status);
    container.append(this.el);
  }

  get hasOptions() {
    return this.childrenOf(this.trail[0].groupId).length > 0;
  }

  childrenOf(groupId) {
    return this.groups.get(groupId) ?? [];
  }

  get current() {
    return this.trail[this.trail.length - 1];
  }

  // Called each time the host accordion item opens
  show() {
    // Reopen on the level holding the current choice, not wherever browsing stopped
    if (this.selection) this.trail = this.selection.trail.slice();
    this.render();
  }

  descend(option) {
    this.trail.push({ groupId: option.LinkToGroup, label: labelOf(option), via: option, skipped: false });
    // Pass through groups whose only option is another link
    for (;;) {
      const children = this.childrenOf(this.current.groupId);
      if (children.length !== 1 || isLeaf(children[0])) break;
      this.current.skipped = true;
      const only = children[0];
      this.trail.push({ groupId: only.LinkToGroup, label: labelOf(only), via: only, skipped: false });
    }
    this.render('forward');
    this.focusFirstOption();
  }

  // One real level up (past skipped levels); refocuses the row we came from
  ascend() {
    let index = this.trail.length - 2;
    while (index > 0 && this.trail[index].skipped) index--;
    if (index < 0) return;
    const cameFrom = this.trail[index + 1].via;
    this.trail.length = index + 1;
    this.render('back');
    const row = cameFrom && this.view.querySelector(`[data-path="${CSS.escape(cameFrom.path)}"]`);
    if (row) row.focus();
    else this.focusFirstOption();
  }

  select(option) {
    this.selection = { option, trail: this.trail.slice() };
    this.syncChecked();
    this.onSelect?.(option);
    this.container.dispatchEvent(
      new CustomEvent('configurator-change', { bubbles: true, detail: { option } }),
    );
    // After the change event, so Continue skips this now-complete group.
    // Swapping only nav and footer leaves focus on the option
    this.view.querySelector('.drill-nav')?.replaceWith(this.renderNav());
    this.refreshFooter();
  }

  // Clears the choice and returns to the root level. `focus` is off for
  // reset-all, which shouldn't pull focus into whichever item it touched last.
  reset({ focus = true } = {}) {
    if (!this.selection) return;
    this.selection = null;
    this.trail.length = 1;
    // Closed items re-render on open anyway
    if (this.rendered) this.render(focus ? 'back' : undefined);
    this.onSelect?.(null);
    this.container.dispatchEvent(
      new CustomEvent('configurator-change', { bubbles: true, detail: { option: null } }),
    );
    // The Reset button is gone after re-render, so focus needs a new home
    if (focus) this.focusFirstOption();
  }

  // Puts back a selection taken from `selection` earlier (Undo of reset-all)
  restore(selection) {
    if (!selection) return;
    this.selection = { option: selection.option, trail: selection.trail.slice() };
    this.trail = selection.trail.slice();
    if (this.rendered) this.render();
    this.onSelect?.(selection.option);
    this.container.dispatchEvent(
      new CustomEvent('configurator-change', { bubbles: true, detail: { option: selection.option } }),
    );
  }

  // Also called when another group's choice changes where Continue leads
  refreshFooter() {
    this.view.querySelector('.drill-footer')?.replaceWith(this.renderFooter());
  }

  render(direction) {
    this.rendered = true;
    const { groupId, label } = this.current;
    const options = this.childrenOf(groupId);

    const level = document.createElement('div');
    level.className = 'drill-level';
    if (direction) level.dataset.direction = direction;
    level.append(this.renderNav());

    if (options.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drill-empty';
      empty.textContent = 'No options available.';
      level.append(empty);
    } else if (options.every((o) => isLeaf(o) && o.swatch)) {
      level.append(this.renderSwatches(options, label));
    } else {
      level.append(this.renderList(options, label));
    }
    level.append(this.renderFooter());

    this.view.replaceChildren(level);
    if (direction) this.announce(`${label}, ${options.length} options`);
  }

  announce(message) {
    // Cleared first so the same message twice in a row is still read
    this.status.textContent = '';
    requestAnimationFrame(() => {
      this.status.textContent = message;
    });
  }

  // Top row: icon Back and the current level's name, then Reset once
  // something is chosen. Back and the name are left out at the root, where the
  // name would repeat the accordion header.
  renderNav() {
    const nav = document.createElement('div');
    nav.className = 'drill-nav';
    const nested = this.trail.length > 1;
    nav.hidden = !nested && !this.selection;
    if (nav.hidden) return nav;

    if (nested) {
      const back = iconButton('drill-back', 'Back', ARROW_LEFT);
      back.addEventListener('click', () => this.ascend());
      nav.append(back);
    }
    const title = document.createElement('span');
    title.className = 'drill-title';
    if (nested) {
      // The path between the header and this level, small and grey above the
      // name, so the grade (which sets the price) stays in view
      const path = this.trail.slice(1, -1).map((entry) => entry.label);
      if (path.length) {
        const crumbs = document.createElement('span');
        crumbs.className = 'drill-path';
        crumbs.textContent = path.join(' › ');
        title.append(crumbs);
      }
      const name = document.createElement('span');
      name.className = 'drill-name';
      name.textContent = this.current.label;
      title.append(name);
    }
    nav.append(title);

    if (this.selection) {
      const reset = navButton('drill-reset', 'Reset', ROTATE_CCW);
      reset.addEventListener('click', () => this.reset());
      nav.append(reset);
    }
    return nav;
  }

  // Bottom row once something is chosen: Continue to the next group that
  // still needs a choice. Hidden, not omitted, so it can be swapped.
  renderFooter() {
    const footer = document.createElement('div');
    footer.className = 'drill-footer';
    const next = this.selection && this.next?.();
    footer.hidden = !next;
    if (footer.hidden) return footer;

    const go = navButton('drill-continue', `Continue to ${next.label}`, CHEVRON_RIGHT);
    go.setAttribute('variant', 'brand');
    go.addEventListener('click', next.open);
    footer.append(go);
    return footer;
  }

  // Choices are radios; rows that open a level are plain buttons, and show
  // the current choice when it lies down their branch
  renderList(options, label) {
    const list = document.createElement('ul');
    list.className = 'drill-list';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', label);

    for (const option of options) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'drill-row';
      button.dataset.path = option.path;

      const text = document.createElement('span');
      text.className = 'drill-row-label';
      text.textContent = labelOf(option);
      button.append(text);

      if (isLeaf(option)) {
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-checked', 'false');
        button.append(icon(CHECK, 'drill-row-check'));
        button.addEventListener('click', () => this.select(option));
      } else {
        button.dataset.branch = '';
        // A brand dot marks the branch holding the choice; the choice's name
        // stays in the row's accessible name for screen readers
        const dot = document.createElement('span');
        dot.className = 'drill-row-dot';
        dot.setAttribute('aria-hidden', 'true');
        const choice = document.createElement('span');
        choice.className = 'drill-row-choice visually-hidden';
        button.append(dot, choice, icon(CHEVRON_RIGHT, 'drill-row-chevron'));
        button.addEventListener('click', () => this.descend(option));
      }
      li.append(button);
      list.append(li);
    }
    this.syncChecked(list);
    return list;
  }

  renderSwatches(options, label) {
    const group = document.createElement('kd-swatch-group');
    group.className = 'swatch-grid';
    group.toggleAttribute('fill', true);
    group.label = label;

    for (const option of options) {
      const swatch = document.createElement('kd-swatch');
      swatch.value = option.path;
      swatch.label = labelOf(option);
      swatch.detail = swatchCode(option.swatch);
      swatch.src = swatchUrl(option.swatch);
      swatch.toggleAttribute('show-label', true);
      swatch.option = option;
      group.append(swatch);
    }
    this.syncChecked(group);
    if (options.length < FILTER_MIN_SWATCHES) return group;

    const wrapper = document.createElement('div');
    wrapper.className = 'drill-swatches';
    wrapper.append(this.renderFilter(group, label), group);
    return wrapper;
  }

  // Filter button above the grid; it opens a field that narrows the swatches
  // by name or code as you type. Closing it shows them all again.
  renderFilter(group, label) {
    const bar = document.createElement('div');
    bar.className = 'drill-filter';

    const toggle = navButton('drill-filter-toggle', 'Filter', FILTER);
    const count = document.createElement('span');
    count.className = 'drill-filter-count';
    count.setAttribute('aria-hidden', 'true');

    const field = document.createElement('kd-input');
    field.className = 'drill-filter-field';
    field.setAttribute('size', 'small');
    field.setAttribute('placeholder', 'Name or code');
    field.toggleAttribute('with-clear', true);
    field.hidden = true;
    const fieldLabel = hiddenText(`Filter ${label}`);
    fieldLabel.slot = 'label';
    field.append(fieldLabel);

    const empty = document.createElement('p');
    empty.className = 'drill-empty';
    empty.hidden = true;

    const total = group.querySelectorAll('kd-swatch').length;
    const apply = () => {
      const query = field.hidden ? '' : field.value.trim().toLowerCase();
      const shown = group.filter(query
        ? (swatch) => `${swatch.label} ${swatch.detail}`.toLowerCase().includes(query)
        : null);
      count.textContent = query ? `${shown} of ${total}` : `${total} options`;
      empty.hidden = !query || shown > 0;
      empty.textContent = `No matches for “${field.value.trim()}”`;
      group.hidden = !empty.hidden;
      toggle.toggleAttribute('data-active', Boolean(query));
      if (query) this.announce(shown ? `${shown} of ${total} shown` : 'No matches');
    };

    const close = () => {
      field.value = '';
      field.hidden = true;
      toggle.setAttribute('variant', 'neutral');
      apply();
    };

    toggle.addEventListener('click', () => {
      if (!field.hidden) {
        close();
        return;
      }
      field.hidden = false;
      toggle.setAttribute('variant', 'brand');
      field.focus();
    });
    field.addEventListener('kd-input', apply);
    field.addEventListener('kd-clear', apply);
    // Escape clears, then closes; it never reaches the drill's Back handling
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (field.value) {
        field.value = '';
        apply();
      } else {
        close();
        toggle.focus();
      }
    });

    const row = document.createElement('div');
    row.className = 'drill-filter-row';
    row.append(count, toggle);
    bar.append(row, field, empty);
    apply();
    return bar;
  }

  // Mirror the selection onto whatever rows/swatches are under `root`
  syncChecked(root = this.view) {
    const path = this.selection?.option.path;
    const onPath = new Set(this.selection?.trail.map((entry) => entry.via?.path));
    const choice = this.selection ? labelOf(this.selection.option) : '';

    const groups = root.localName === 'kd-swatch-group' ? [root] : root.querySelectorAll('kd-swatch-group');
    groups.forEach((group) => {
      group.value = path ?? '';
    });
    root.querySelectorAll('.drill-row[role="radio"]').forEach((row) => {
      row.setAttribute('aria-checked', String(row.dataset.path === path));
    });
    root.querySelectorAll('.drill-row[data-branch]').forEach((row) => {
      const onBranch = onPath.has(row.dataset.path);
      row.toggleAttribute('data-on-path', onBranch);
      row.querySelector('.drill-row-choice').textContent = onBranch ? `, ${choice}` : '';
    });
  }

  focusFirstOption() {
    const first = this.view.querySelector('.drill-row, kd-swatch-group');
    if (first?.isConnected) first.focus();
  }

  handleSwatchChange = (event) => {
    const group = event.target.closest?.('kd-swatch-group');
    if (!group) return;
    const swatch = [...group.querySelectorAll('kd-swatch')].find((s) => s.value === group.value);
    if (swatch?.option) this.select(swatch.option);
  };

  handleKeydown = (event) => {
    if (event.key !== 'Escape' && event.key !== 'Backspace') return;
    if (this.trail.length < 2) return;
    // Backspace in the filter field edits the text, not the level
    if (event.target.closest?.('.drill-filter-field')) return;
    // Handled here so Escape doesn't also close an enclosing drawer or dialog
    event.preventDefault();
    event.stopPropagation();
    this.ascend();
  };
}
