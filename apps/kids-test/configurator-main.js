import './components/kd-swatch-group.js';
import { DrillDown, indexGroups } from './option-tree.js';

async function loadOptions() {
  const [products, groups, product] = await Promise.all([
    fetch('data/product_options.json').then((r) => r.json()),
    fetch('data/group_options.json').then((r) => r.json()),
    fetch('data/product.json').then((r) => r.json())
  ]);
  return { products, groups, product};
}

// Header: product option name, then a status slot for the choice or a badge
function renderHeader(item, label) {
  const header = document.createElement('span');
  header.slot = 'header';
  header.className = 'option-header';

  const title = document.createElement('span');
  // textContent, not innerHTML: the description is data, not markup
  title.textContent = label;

  const status = document.createElement('span');
  status.className = 'option-status';

  header.append(title, status);
  item.append(header);
  return status;
}

// Header status: the current choice, or a badge while there's none. The badge
// stays neutral ("Choose") until a quote is attempted, then turns to a warning,
// so a fresh page isn't covered in alerts before anyone has done anything.
function showChoice(status, option, flagged) {
  if (option) {
    const choice = document.createElement('span');
    choice.className = 'option-choice';
    choice.textContent = option.op_enhanced_description || option.op_description;
    status.replaceChildren(choice);
  } else {
    const badge = document.createElement('kd-badge');
    badge.setAttribute('variant', flagged ? 'warning' : 'neutral');
    if (!flagged) badge.setAttribute('appearance', 'plain');
    badge.setAttribute('size', 'sm');
    badge.toggleAttribute('pill', true);
    badge.textContent = flagged ? 'Incomplete' : 'Choose';
    status.replaceChildren(badge);
  }
}

// Opens an item the way a click on its header would (single-open included),
// then moves focus to its header so keyboard and screen reader users follow
function openItem(entry, entries) {
  for (const other of entries) {
    if (other !== entry) other.item.open = false;
  }
  entry.item.open = true;
  
  entry.drill.show();
  entry.item.focus();
  entry.item.scrollIntoView({ block: 'nearest' });
}

// The next group still needing a choice, searching forward and wrapping
function nextIncomplete(entry, entries) {
  const index = entries.indexOf(entry);
  const ordered = [...entries.slice(index + 1), ...entries.slice(0, index)];
  return ordered.find((other) => !other.drill.selection) ?? null;
}

// One accordion item per product option, each with a drill-down over its group
// tree. Options with nothing to choose are left out rather than opening onto
// an empty panel. Returns the entries so page-level controls can act on them.
function renderProductOptions(accordion, products, groups) {
  const entries = [];
  const state = { flagged: false };

  for (const option of products) {
    if (!groups.get(option.groupId)?.length) continue;

    const item = document.createElement('kd-accordion-item');
    item.dataset.groupId = option.groupId;
    const status = renderHeader(item, option.EnhancedDescription);
    const entry = { item, status, label: option.EnhancedDescription };

    entry.drill = new DrillDown(item, {
      groups,
      rootGroupId: option.groupId,
      rootLabel: option.EnhancedDescription,
      onSelect: (choice) => showChoice(status, choice, state.flagged),
      next: () => {
        const target = nextIncomplete(entry, entries);
        return target && { label: target.label, open: () => openItem(target, entries) };
      },
    });
    showChoice(status, null, state.flagged);

    // Levels are built on open, so closed items cost nothing
    item.addEventListener('kd-toggle', (event) => {
      if (event.target === item && event.detail.open) entry.drill.show();
    });

    accordion.append(item);
    entries.push(entry);
  }

  // A choice in one group changes where the others' Continue leads
  accordion.addEventListener('configurator-change', () => {
    entries.forEach((entry) => entry.drill.refreshFooter());
  });

  // Called when a quote is attempted: unfinished groups now read as warnings
  const flagIncomplete = () => {
    state.flagged = true;
    for (const entry of entries) {
      if (!entry.drill.selection) showChoice(entry.status, null, true);
    }
  };
  return { entries, flagIncomplete };
}

// Shown only while some option has a choice to clear. Clearing everything is
// one click away on the canvas, so it offers Undo rather than asking first.
function wireResetAll(button, accordion, entries) {
  const sync = () => {
    button.hidden = !entries.some((entry) => entry.drill.selection);
  };
  accordion.addEventListener('configurator-change', sync);
  button.addEventListener('click', () => {
    const saved = entries.map((entry) => entry.drill.selection);
    entries.forEach((entry) => entry.drill.reset({ focus: false }));
    // The button just hid itself; park focus on the canvas instead of <body>
    document.getElementById('app')?.focus();
  });
  sync();
}

// Canvas summary: model number and list price. The first price entry is the
// list price; the currency comes from the catalog. Stays hidden without data.
function renderProductSummary(summary, product) {
  const listPrice = product?.price?.[0]?.amount;
  if (!product?.modelNumber || listPrice == null) return;

  const currency = product.catalog?.currency || 'USD';
  const price = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    // "$350.00", not "US$350.00", in locales outside the currency's home
    currencyDisplay: 'narrowSymbol',
  }).format(listPrice);
  summary.querySelector('[data-field="model"]').textContent = product.modelNumber;
  summary.querySelector('[data-field="price"]').textContent = price;
  summary.hidden = false;
}

// Loaded only by configurator.html; the guards keep it safe if the markup changes
const accordion = document.querySelector('.drawer-content kd-accordion');
if (accordion) {
  loadOptions().then(({ products, groups, product }) => {
    const summary = document.getElementById('product-summary');
    if (summary) renderProductSummary(summary, product);
    const { entries, flagIncomplete } = renderProductOptions(accordion, products, indexGroups(groups));
    const resetAll = document.getElementById('reset-all');
    if (resetAll) wireResetAll(resetAll, accordion, entries);
    document.getElementById('get-quote')?.addEventListener('click', flagIncomplete);
  });
}
