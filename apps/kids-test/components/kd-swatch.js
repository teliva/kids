// <kd-swatch> needs <kd-spinner> from the kids library, which main.js registers.

const styles = new CSSStyleSheet();
styles.replaceSync(`
  :host {
    display: inline-block;
    font-family: var(--kd-font-family);
    --size: 64px;
  }

  [hidden],
  :host([hidden]) {
    display: none !important;
  }

  .control {
    display: inline-flex;
    flex-direction: column;
    gap: var(--kd-space-1);
    position: relative;
    cursor: pointer;
  }

  /* Name under the swatch (show-label): up to two lines at the swatch's
     width. The detail shows in its tooltip only; codes don't fit this narrow */
  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    width: var(--size);
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: var(--kd-font-size-xs, 0.75rem);
    line-height: var(--kd-line-height-snug);
    color: var(--kd-color-gray-90);
  }

  .name[hidden] {
    display: none;
  }

  :host([checked]) .name {
    color: var(--kd-color-brand);
  }

  :host([disabled]) .control {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .swatch {
    position: relative;
    width: var(--size);
    height: var(--size);
    border-radius: var(--kd-radius-sm);
    overflow: hidden;
    background: var(--kd-color-gray-10);
    outline: 2px solid transparent;
    outline-offset: 1px;
    transition:
      outline-color 0.2s ease,
      box-shadow 0.2s ease;
  }

  .control:hover .swatch {
    box-shadow: var(--kd-box-shadow-sm);
  }

  :host([checked]) .swatch {
    outline-color: var(--kd-color-brand);
  }

  .input:focus-visible ~ .swatch {
    box-shadow: 0 0 0 3px
      color-mix(in srgb, var(--kd-color-brand) 35%, transparent);
  }

  .image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity 0.2s ease;
  }

  .image.loaded {
    opacity: 1;
  }

  .fallback {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--kd-color-gray-20);
    color: var(--kd-color-gray-50);
  }

  .fallback svg {
    width: 1.25rem;
    height: 1.25rem;
  }

  kd-spinner {
    position: absolute;
    inset: 0;
    margin: auto;
    --size: 1.25rem;
  }

  .badge {
    position: absolute;
    right: 3px;
    bottom: 3px;
    width: 1rem;
    height: 1rem;
    border-radius: var(--kd-radius-full);
    background: var(--kd-color-brand);
    color: contrast-color(var(--kd-color-brand));
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 0 0 2px var(--kd-color-gray-05);
  }

  .badge svg {
    width: 0.625rem;
    height: 0.625rem;
  }
`);

const template = document.createElement('template');
template.innerHTML = `
  <label class="control" part="control">
    <input class="input" part="input" type="radio" />
    <span class="swatch" part="swatch">
      <img class="image" part="image" alt="" loading="lazy" decoding="async" />
      <kd-spinner part="spinner"></kd-spinner>
      <span class="fallback" part="fallback" aria-hidden="true" hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m21 15-5-5L5 21" />
          <path d="M21 3 3 21" />
          <rect x="3" y="3" width="18" height="18" rx="2" />
        </svg>
      </span>
      <span class="badge" part="badge" aria-hidden="true" hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    </span>
    <span class="name" part="name" aria-hidden="true" hidden></span>
  </label>
`;

/**
 * A single selectable finish/fabric swatch. The radio input lives in this
 * element's shadow root, so `name` does not group swatches natively — the
 * host page must enforce exclusive selection (listen for `kd-change`).
 *
 * ```html
 * <kd-swatch value="kfi_1504" label="Ballistic Blue" src="https://.../BB(U)-sm.jpg"></kd-swatch>
 * ```
 *
 * Attributes/properties: name, value, label, detail, src, checked, disabled.
 * `detail` is secondary text, such as a fabric code. With `show-label`, the
 * label shows under the swatch, with label and detail in its tooltip.
 * Properties only: tabbable, posinset, setsize (set by <kd-swatch-group>).
 */
export class KdSwatch extends HTMLElement {
  static observedAttributes = ['name', 'value', 'label', 'detail', 'src', 'checked', 'disabled', 'show-label'];

  #tabbable = true;
  #posinset;
  #setsize;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [styles];
    root.append(template.content.cloneNode(true));

    this.inputEl = root.querySelector('.input');
    this.imageEl = root.querySelector('.image');
    this.spinnerEl = root.querySelector('kd-spinner');
    this.fallbackEl = root.querySelector('.fallback');
    this.badgeEl = root.querySelector('.badge');
    this.nameEl = root.querySelector('.name');

    this.inputEl.addEventListener('change', this.handleChange);
    this.inputEl.addEventListener('focus', this.handleFocus);
    this.inputEl.addEventListener('blur', this.handleBlur);
    this.imageEl.addEventListener('load', () => this.setStatus('loaded'));
    this.imageEl.addEventListener('error', () => this.setStatus('error'));

    this.updateInput();
    this.updateSrc();
  }

  connectedCallback() {
    // Properties set before the element was defined shadow the accessors
    for (const prop of ['name', 'value', 'label', 'detail', 'src', 'checked', 'disabled', 'tabbable', 'posinset', 'setsize']) {
      if (Object.hasOwn(this, prop)) {
        const value = this[prop];
        delete this[prop];
        this[prop] = value;
      }
    }
  }

  attributeChangedCallback(name) {
    if (name === 'src') this.updateSrc();
    else this.updateInput();
  }

  get name() { return this.getAttribute('name') ?? ''; }
  set name(value) { this.setAttribute('name', value); }

  get value() { return this.getAttribute('value') ?? ''; }
  set value(value) { this.setAttribute('value', value); }

  get label() { return this.getAttribute('label') ?? ''; }
  set label(value) { this.setAttribute('label', value); }

  get detail() { return this.getAttribute('detail') ?? ''; }
  set detail(value) { this.setAttribute('detail', value); }

  get src() { return this.getAttribute('src') ?? ''; }
  set src(value) { this.setAttribute('src', value); }

  get checked() { return this.hasAttribute('checked'); }
  set checked(value) { this.toggleAttribute('checked', Boolean(value)); }

  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }

  /**
   * Whether the radio is a Tab stop. `<kd-swatch-group>` sets this so only one
   * swatch per group is (roving tabindex); standalone swatches leave it on.
   */
  get tabbable() { return this.#tabbable; }
  set tabbable(value) {
    this.#tabbable = Boolean(value);
    this.updateInput();
  }

  /** Position and group size for assistive tech, set by `<kd-swatch-group>`.
   *  Each radio sits in its own shadow root, so the browser can't count them. */
  get posinset() { return this.#posinset; }
  set posinset(value) {
    this.#posinset = value;
    this.updateInput();
  }

  get setsize() { return this.#setsize; }
  set setsize(value) {
    this.#setsize = value;
    this.updateInput();
  }

  focus(options) {
    this.inputEl.focus(options);
  }

  click() {
    this.inputEl.click();
  }

  updateInput() {
    const input = this.inputEl;
    if (this.name) input.name = this.name;
    else input.removeAttribute('name');
    input.value = this.value;
    input.checked = this.checked;
    input.disabled = this.disabled;
    input.tabIndex = this.#tabbable ? 0 : -1;
    input.setAttribute('aria-label', this.label || this.value);
    setOptionalAttribute(input, 'aria-posinset', this.#posinset);
    setOptionalAttribute(input, 'aria-setsize', this.#setsize);
    this.badgeEl.hidden = !this.checked;

    this.nameEl.hidden = !this.hasAttribute('show-label');
    this.nameEl.textContent = this.label;
    this.nameEl.title = [this.label, this.detail].filter(Boolean).join(' · ');
  }

  updateSrc() {
    this.setStatus('loading');
    this.imageEl.setAttribute('src', this.src);
  }

  setStatus(status) {
    this.imageEl.classList.toggle('loaded', status === 'loaded');
    this.spinnerEl.hidden = status !== 'loading';
    this.fallbackEl.hidden = status !== 'error';
  }

  handleChange = () => {
    this.checked = this.inputEl.checked;
    this.dispatchEvent(new CustomEvent('kd-input', { bubbles: true, composed: true }));
    this.dispatchEvent(new CustomEvent('kd-change', { bubbles: true, composed: true }));
  };

  handleFocus = () => {
    this.dispatchEvent(new CustomEvent('kd-focus', { bubbles: true, composed: true }));
  };

  handleBlur = () => {
    this.dispatchEvent(new CustomEvent('kd-blur', { bubbles: true, composed: true }));
  };
}

function setOptionalAttribute(el, name, value) {
  if (value === undefined || value === null) el.removeAttribute(name);
  else el.setAttribute(name, String(value));
}

customElements.define('kd-swatch', KdSwatch);
