import './kd-swatch.js';

const styles = new CSSStyleSheet();
styles.replaceSync(`
  :host {
    display: block;
    font-family: var(--kd-font-family);
    --gap: var(--kd-space-2);
  }

  /* As many fixed-size columns as fit; leftover space goes between them so
     both edges line up with the container */
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, var(--kd-swatch-group-size, 64px));
    justify-content: space-between;
    gap: var(--gap);
    row-gap: var(--kd-swatch-group-row-gap, var(--gap));
  }

  ::slotted(kd-swatch) {
    --size: var(--kd-swatch-group-size, 64px);
  }

  /* With the fill attribute, swatches grow to fill --kd-swatch-group-columns columns
     instead, so the gap is the same across and down */
  :host([fill]) {
    container-type: inline-size;
  }

  :host([fill]) .grid {
    grid-template-columns: repeat(var(--kd-swatch-group-columns, 4), auto);
  }

  :host([fill]) ::slotted(kd-swatch) {
    --size: calc(
      (100cqi - (var(--kd-swatch-group-columns, 4) - 1) * var(--gap))
        / var(--kd-swatch-group-columns, 4)
    );
  }
`);

const template = document.createElement('template');
template.innerHTML = `
  <div class="grid" part="grid" role="radiogroup">
    <slot></slot>
  </div>
`;

/**
 * A radio group of `<kd-swatch>` elements in a grid.
 *
 * Each swatch's radio lives in its own shadow root, so the browser can't group
 * them; this element does it instead: exclusive selection, one Tab stop
 * (roving tabindex), arrow keys that move and select, and set position for
 * assistive tech.
 *
 * ```html
 * <kd-swatch-group label="Florence" value="kfi_1504">
 *   <kd-swatch value="kfi_1504" label="Scorza" src="..."></kd-swatch>
 *   <kd-swatch value="kfi_1505" label="Struzzo" src="..."></kd-swatch>
 * </kd-swatch-group>
 * ```
 *
 * Fires `kd-change` when the user selects a swatch; read `value`.
 * CSS custom property `--kd-swatch-group-size`: swatch edge length (default 64px).
 * With the `fill` attribute, swatches instead size to fill
 * `--kd-swatch-group-columns` columns (default 4) with equal gaps.
 * `--kd-swatch-group-row-gap` overrides the gap between rows.
 */
export class KdSwatchGroup extends HTMLElement {
  static observedAttributes = ['label', 'value'];

  /** `value` of the selected swatch; empty for none. */
  #value = '';

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [styles];
    root.append(template.content.cloneNode(true));

    this.gridEl = root.querySelector('.grid');
    this.slotEl = root.querySelector('slot');
    this.slotEl.addEventListener('slotchange', this.sync);

    // On the host: swatch events are retargeted to the swatch, a light-DOM child
    this.addEventListener('kd-change', this.handleSwatchChange);
    this.addEventListener('keydown', this.handleKeydown);
  }

  connectedCallback() {
    // Properties set before the element was defined shadow the accessors
    for (const prop of ['label', 'value']) {
      if (Object.hasOwn(this, prop)) {
        const value = this[prop];
        delete this[prop];
        this[prop] = value;
      }
    }
  }

  attributeChangedCallback(name, _old, value) {
    if (name === 'label') this.gridEl.setAttribute('aria-label', value ?? '');
    else this.value = value ?? '';
  }

  /** Accessible name of the group. */
  get label() { return this.getAttribute('label') ?? ''; }
  set label(value) { this.setAttribute('label', value); }

  get value() { return this.#value; }
  set value(value) {
    this.#value = String(value ?? '');
    this.sync();
  }

  /** Focuses the selected swatch, or the first enabled one. */
  focus(options) {
    this.activeSwatch?.focus(options);
  }

  get swatchEls() {
    return this.slotEl.assignedElements().filter((el) => el.localName === 'kd-swatch');
  }

  get selected() {
    return this.swatchEls.find((swatch) => swatch.value === this.#value) ?? null;
  }

  /** Swatches left showing by `filter()`. */
  get visible() {
    return this.swatchEls.filter((swatch) => !swatch.hidden);
  }

  get enabled() {
    return this.visible.filter((swatch) => !swatch.disabled);
  }

  // The one Tab stop: the selected swatch, else the first enabled one
  get activeSwatch() {
    const selected = this.selected;
    return selected && !selected.disabled && !selected.hidden ? selected : this.enabled[0];
  }

  /**
   * Hides the swatches `predicate` rejects; null shows them all. Arrow keys,
   * the Tab stop and set position skip hidden swatches. Returns how many show.
   */
  filter(predicate) {
    for (const swatch of this.swatchEls) swatch.hidden = predicate ? !predicate(swatch) : false;
    this.sync();
    return this.visible.length;
  }

  sync = () => {
    const visible = this.visible;
    const active = this.activeSwatch;
    this.swatchEls.forEach((swatch) => {
      swatch.checked = swatch.value === this.#value;
      swatch.tabbable = swatch === active;
    });
    visible.forEach((swatch, index) => {
      swatch.posinset = index + 1;
      swatch.setsize = visible.length;
    });
  };

  choose(swatch) {
    if (swatch.value === this.#value) return;
    this.#value = swatch.value;
    this.dispatchEvent(new CustomEvent('kd-change', { bubbles: true, composed: true }));
  }

  swatchFrom(event) {
    const swatch = event.target.closest?.('kd-swatch');
    return swatch && this.swatchEls.includes(swatch) ? swatch : null;
  }

  handleSwatchChange = (event) => {
    const swatch = this.swatchFrom(event);
    // Our own kd-change passes through here too; only swatch events stop
    if (!swatch) return;
    event.stopPropagation();
    this.choose(swatch);
    // The radio checked itself; resync so the previous one unchecks
    this.sync();
  };

  // Radio pattern: arrows move focus and select, wrapping at the ends
  handleKeydown = (event) => {
    const current = this.swatchFrom(event);
    const enabled = this.enabled;
    if (!current || enabled.length === 0) return;

    const index = enabled.indexOf(current);
    let next;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = enabled[(index + 1) % enabled.length];
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = enabled[(index - 1 + enabled.length) % enabled.length];
        break;
      case 'Home':
        next = enabled[0];
        break;
      case 'End':
        next = enabled[enabled.length - 1];
        break;
      default:
        return;
    }
    event.preventDefault();
    this.choose(next);
    this.sync();
    next.focus();
  };
}

customElements.define('kd-swatch-group', KdSwatchGroup);
