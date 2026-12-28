import { db } from './firebase-init.js';
import {
  collection,
  getDocs
} from 'https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js';
import { initScrollReveal } from './reveal.js';

const PHONE = '254794529421'; // 0794529421 with country code, no leading zero
const FIRESTORE_PRODUCTS_URL =
  'https://firestore.googleapis.com/v1/projects/the-emporium-b50e5/databases/(default)/documents/products';
const MASK_PARAMS = ['name', 'brand', 'category', 'price', 'unit', 'inStock', 'imageVersion']
  .map((f) => `mask.fieldPaths=${f}`)
  .join('&');
const remoteImageCache = new Map();
const remoteImageObserver =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const target = entry.target;
            remoteImageObserver.unobserve(target);
            hydrateRemoteImage(target._product, target);
          });
        },
        { rootMargin: '240px 0px' }
      )
    : null;

function decodeFirestoreValue(value) {
  if (!value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('nullValue' in value) return null;
  return null;
}

function decodeFirestoreDoc(doc) {
  const id = doc.name.split('/').pop();
  const data = { id };
  for (const [key, val] of Object.entries(doc.fields || {})) {
    data[key] = decodeFirestoreValue(val);
  }
  return data;
}

async function fetchProductMetadata() {
  const items = [];
  let pageToken = '';
  do {
    const query = `pageSize=100&${MASK_PARAMS}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(`${FIRESTORE_PRODUCTS_URL}?${query}`);
    if (!res.ok) throw new Error(`Firestore REST error: ${res.status}`);
    const payload = await res.json();
    (payload.documents || []).forEach((doc) => items.push(decodeFirestoreDoc(doc)));
    pageToken = payload.nextPageToken || '';
  } while (pageToken);
  return items;
}

async function hydrateRemoteImage(product, photoEl) {
  if (!product || !photoEl) return;
  let src = remoteImageCache.get(product.id);
  if (src === undefined) {
    try {
      const res = await fetch(`${FIRESTORE_PRODUCTS_URL}/${encodeURIComponent(product.id)}?mask.fieldPaths=image`);
      if (!res.ok) return;
      const payload = await res.json();
      src = decodeFirestoreValue(payload.fields?.image) || '';
      remoteImageCache.set(product.id, src);
    } catch {
      return;
    }
  }
  if (!src) {
    const placeholder = photoEl.querySelector('.product-placeholder');
    if (placeholder) placeholder.innerHTML = '<span class="material-symbols-outlined">nutrition</span>No photo';
    return;
  }
  product.image = src;
  const img = document.createElement('img');
  img.src = src;
  img.alt = product.name || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  const placeholder = photoEl.querySelector('.product-placeholder');
  if (placeholder) placeholder.replaceWith(img);
}

const CATEGORY_LABELS = {
  all: 'All',
  tea: 'Tea',
  'tea-bags': 'Tea bags',
  coffee: 'Coffee',
  'spices-powder': 'Spices powder',
  'spices-whole': 'Spices whole',
  herbs: 'Herbs',
  salt: 'Salt',
  nuts: 'Nuts',
  'dried-fruits': 'Dried fruits',
  honey: 'Honey',
  oils: 'Oils',
  others: 'Others'
};

const CATEGORY_ORDER = [
  'tea',
  'tea-bags',
  'coffee',
  'spices-powder',
  'spices-whole',
  'herbs',
  'salt',
  'nuts',
  'dried-fruits',
  'honey',
  'oils',
  'others'
];

function spiceSubcategory(text) {
  if (/curry\s*powder|cayenne|paprika/.test(text)) return 'spices-powder';
  if (/clove|cardamom|caddamon|jira|jeera|\bcumin\b|cinnamon|black\s*pepper|pepper\s*whole|peppercorn/.test(text)) {
    return 'spices-whole';
  }
  if (/powder|ground|masala/.test(text)) return 'spices-powder';
  if (/whole|stick|seed|pod/.test(text)) return 'spices-whole';
  return 'spices-powder';
}

function productCategory(product) {
  const current = product.category || '';
  const text = `${product.name || ''} ${product.brand || ''} ${product.unit || ''}`.toLowerCase();
  if (/moringa/.test(text)) return 'herbs';
  if (/hibiscus/.test(text)) return 'others';
  if (current === 'teas') return /\b(bag|bags|teabag|teabags)\b/.test(text) ? 'tea-bags' : 'tea';
  if (current === 'coffeehoney') return /honey|asali/.test(text) ? 'honey' : 'coffee';
  if (current === 'saltnuts') return /salt|pink salt/.test(text) ? 'salt' : /nut|cashew|almond|peanut/.test(text) ? 'nuts' : 'others';
  if (current === 'spices' || current === 'spices-powder' || current === 'spices-whole') {
    if (/herb|oregano|thyme|rosemary|basil|mint/.test(text)) return 'herbs';
    if (/dried.?fruit|raisin|date|cranberr|prune/.test(text)) return 'dried-fruits';
    if (current === 'spices-powder' || current === 'spices-whole') return current;
    return spiceSubcategory(text);
  }
  if (current === 'oils') return /tonic/.test(text) ? 'others' : 'oils';
  if (CATEGORY_LABELS[current]) return current;
  return 'others';
}

const grid = document.getElementById('product-grid');
const gridCount = document.getElementById('grid-count');
const featuredGrid = document.getElementById('featured-grid');
const searchInput = document.getElementById('search-input');
const headerSearchForm = document.getElementById('header-search-form');
const headerSearchInput = document.getElementById('header-search-input');
const headerSearchSuggestions = document.getElementById('header-search-suggestions');
const shopMenuToggle = document.getElementById('shop-menu-toggle');
const shopMenuPanel = document.getElementById('shop-menu-panel');
const collectionsScroll = document.getElementById('collections-scroll');
const catalogueTabs = document.getElementById('catalogue-tabs');
const catalogueReset = document.getElementById('catalogue-reset');
const pantrySpotlight = document.getElementById('pantry-spotlight');
const productDialog = document.getElementById('product-dialog');
const productStories = document.getElementById('product-stories');
const dialogVisual = document.getElementById('product-dialog-visual');
const dialogClose = productDialog.querySelector('.product-dialog__close');
const dialogCategory = document.getElementById('product-dialog-category');
const dialogTitle = document.getElementById('product-dialog-title');
const dialogBrand = document.getElementById('product-dialog-brand');
const dialogPrice = document.getElementById('product-dialog-price');
const dialogUnit = document.getElementById('product-dialog-unit');
const dialogStock = document.getElementById('product-dialog-stock');
const dialogOrder = document.getElementById('product-dialog-order');
const detailPurchaseControls = document.getElementById('detail-purchase-controls');
const detailQuantityOutput = document.getElementById('detail-quantity');
const detailQuantityDecrease = document.getElementById('detail-quantity-decrease');
const detailQuantityIncrease = document.getElementById('detail-quantity-increase');
const detailAddToCart = document.getElementById('detail-add-to-cart');
const headerCart = document.getElementById('header-cart');
const cartCount = document.getElementById('cart-count');
const cartDialog = document.getElementById('cart-dialog');
const cartClose = document.getElementById('cart-close');
const cartItems = document.getElementById('cart-items');
const cartSummary = document.getElementById('cart-summary');
const cartCheckout = document.getElementById('cart-checkout');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let allProducts = [];
let currentCategory = 'all';
let searchTerm = '';
let detailState = 'closed';
let detailProduct = null;
let detailSource = null;
let detailFlight = null;
let detailAnimation = null;
let detailQuantity = 1;
let cart = loadCart();

function whatsappUrl(text) {
  return `https://wa.me/${PHONE}?text=${encodeURIComponent(text)}`;
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('emporium-cart') || '[]');
    return Array.isArray(saved) ? saved.filter((item) => item?.product?.id && Number.isInteger(item.quantity) && item.quantity > 0) : [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem('emporium-cart', JSON.stringify(cart));
}

function productMessage(product, quantity = 1) {
  const unit = product.unit ? ` (${product.unit})` : '';
  const price = product.price ? `\nListed price: ${product.price}` : '';
  return `Hi, I'd like to order:\n\n${product.name || 'Product'}${unit}\nQuantity: ${quantity}${price}\n\nPlease confirm availability and the total.`;
}

function cartMessage() {
  const lines = cart.map((item, index) => {
    const unit = item.product.unit ? ` (${item.product.unit})` : '';
    const price = item.product.price ? `\n   Listed price: ${item.product.price}` : '';
    return `${index + 1}. ${item.product.name || 'Product'}${unit}\n   Quantity: ${item.quantity}${price}`;
  });
  return `Hi, I'd like to place this order:\n\n${lines.join('\n\n')}\n\nPlease confirm availability and the total.`;
}

function totalCartItems() {
  return cart.reduce((total, item) => total + item.quantity, 0);
}

function updateCartUi() {
  const quantity = totalCartItems();
  cartCount.textContent = String(quantity);
  headerCart.setAttribute('aria-label', `Open cart, ${quantity} ${quantity === 1 ? 'item' : 'items'}`);
  cartSummary.textContent = `${quantity} ${quantity === 1 ? 'item' : 'items'}`;
  cartCheckout.href = quantity ? whatsappUrl(cartMessage()) : '#';
  cartCheckout.setAttribute('aria-disabled', String(quantity === 0));

  cartItems.replaceChildren();
  if (!cart.length) {
    const empty = document.createElement('p');
    empty.className = 'cart-empty';
    empty.textContent = 'Your cart is empty. Add products to order them together.';
    cartItems.appendChild(empty);
    return;
  }

  cart.forEach((item) => {
    const row = document.createElement('article');
    row.className = 'cart-item';
    const copy = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = item.product.name || 'Product';
    const details = document.createElement('p');
    details.textContent = [item.product.price, item.product.unit].filter(Boolean).join(' · ') || 'Price on request';
    const controls = document.createElement('div');
    controls.className = 'cart-item__controls';
    controls.appendChild(makeQuantityControl(item));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'cart-item__remove';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      cart = cart.filter((entry) => entry.product.id !== item.product.id);
      saveCart();
      updateCartUi();
    });
    controls.appendChild(remove);
    copy.append(title, details, controls);
    row.appendChild(copy);
    cartItems.appendChild(row);
  });
}

function makeQuantityControl(item) {
  const control = document.createElement('div');
  control.className = 'quantity-control';
  control.setAttribute('aria-label', `Quantity for ${item.product.name || 'product'}`);
  const decrease = document.createElement('button');
  decrease.type = 'button';
  decrease.textContent = '−';
  decrease.setAttribute('aria-label', `Decrease quantity of ${item.product.name || 'product'}`);
  decrease.disabled = item.quantity <= 1;
  const output = document.createElement('output');
  output.textContent = String(item.quantity);
  const increase = document.createElement('button');
  increase.type = 'button';
  increase.textContent = '+';
  increase.setAttribute('aria-label', `Increase quantity of ${item.product.name || 'product'}`);
  decrease.addEventListener('click', () => changeCartQuantity(item.product.id, -1));
  increase.addEventListener('click', () => changeCartQuantity(item.product.id, 1));
  control.append(decrease, output, increase);
  return control;
}

function changeCartQuantity(productId, change) {
  const item = cart.find((entry) => entry.product.id === productId);
  if (!item) return;
  item.quantity = Math.max(1, item.quantity + change);
  saveCart();
  updateCartUi();
}

function addToCart(product, quantity) {
  const current = cart.find((item) => item.product.id === product.id);
  if (current) {
    current.quantity += quantity;
    current.product = { ...product };
  } else {
    cart.push({ product: { ...product }, quantity });
  }
  saveCart();
  updateCartUi();
}

function updateDetailQuantity() {
  detailQuantityOutput.value = String(detailQuantity);
  detailQuantityOutput.textContent = String(detailQuantity);
  detailQuantityDecrease.disabled = detailQuantity <= 1;
  if (detailProduct) dialogOrder.href = whatsappUrl(productMessage(detailProduct, detailQuantity));
}

// Wire every generic "message us" entry point (header, hero, bottom nav, footer)
const genericMessage = "Hi, I'd like to know more about your products.";
['header-whatsapp', 'nav-whatsapp', 'footer-whatsapp', 'refill-whatsapp'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.href = whatsappUrl(genericMessage);
});

const wholesaleWhatsApp = document.getElementById('wholesale-whatsapp');
if (wholesaleWhatsApp) {
  wholesaleWhatsApp.href = whatsappUrl("Hi, I'd like to ask about wholesale prices and availability.");
}

function matchesFilters(product) {
  const inCategory = currentCategory === 'all' || productCategory(product) === currentCategory;
  if (!inCategory) return false;
  if (!searchTerm) return true;
  const haystack = `${product.name || ''} ${product.brand || ''}`.toLowerCase();
  return haystack.includes(searchTerm);
}

function buildCard(product) {
  const card = document.createElement('div');
  card.className = 'product-card' + (product.inStock === false ? ' is-out-of-stock' : '');
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `View details for ${product.name || 'this product'}`);

  const photo = document.createElement('div');
  photo.className = 'product-photo';

  if (product.image) {
    const img = document.createElement('img');
    img.src = product.image;
    img.alt = product.name || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    photo.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'product-placeholder';
    placeholder.innerHTML = product._needsRemoteImage
      ? '<span class="material-symbols-outlined">nutrition</span>Loading photo'
      : '<span class="material-symbols-outlined">nutrition</span>No photo';
    photo.appendChild(placeholder);
    if (product._needsRemoteImage) {
      if (remoteImageObserver) {
        photo._product = product;
        remoteImageObserver.observe(photo);
      } else {
        hydrateRemoteImage(product, photo);
      }
    }
  }

  if (product.inStock === false) {
    const badge = document.createElement('span');
    badge.className = 'stock-badge';
    badge.textContent = 'Out of stock';
    photo.appendChild(badge);
  }

  const orderBtn = document.createElement('a');
  orderBtn.className = 'order-btn';
  orderBtn.target = '_blank';
  orderBtn.rel = 'noopener';
  orderBtn.innerHTML = '<span class="material-symbols-outlined">chat</span>';
  const message = `Hi, I'd like to order: ${product.name} (${product.unit || ''}). Price: ${product.price || 'please advise'}.`;
  orderBtn.href = whatsappUrl(message);
  photo.appendChild(orderBtn);

  card.appendChild(photo);

  const info = document.createElement('div');
  info.className = 'product-info';

  const name = document.createElement('h4');
  name.className = 'product-name';
  name.textContent = product.name || '';
  info.appendChild(name);

  const meta = document.createElement('div');
  meta.className = 'product-meta';

  const price = document.createElement('p');
  price.className = 'product-price';
  price.textContent = product.price || 'Price on request';
  meta.appendChild(price);

  if (product.unit) {
    const unit = document.createElement('p');
    unit.className = 'product-unit';
    unit.textContent = product.unit;
    meta.appendChild(unit);
  }

  info.appendChild(meta);

  card.appendChild(info);

  card.addEventListener('click', (event) => {
    if (event.target.closest('.order-btn')) return;
    openProductDetail(product, photo, !reduceMotion);
  });
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    // Keyboard actions stay immediate so frequent browsing never feels delayed.
    openProductDetail(product, photo, false);
  });
  return card;
}

function prepareDetail(product, source) {
  detailProduct = product;
  detailSource = source;
  dialogCategory.textContent = CATEGORY_LABELS[productCategory(product)] || 'Others';
  dialogTitle.textContent = product.name || 'The Emporium selection';
  dialogBrand.textContent = product.brand || '';
  dialogBrand.hidden = !product.brand;
  dialogPrice.textContent = product.price || 'Contact for price';
  dialogUnit.textContent = product.unit || '';
  dialogUnit.hidden = !product.unit;
  dialogStock.textContent = product.inStock === false ? 'Currently unavailable' : 'Available to order';
  dialogStock.classList.toggle('is-out', product.inStock === false);
  detailQuantity = 1;
  updateDetailQuantity();
  dialogOrder.hidden = product.inStock === false;
  detailPurchaseControls.hidden = product.inStock === false;

  const visual = source.cloneNode(true);
  visual.querySelectorAll('.order-btn, .stock-badge').forEach((element) => element.remove());
  dialogVisual.replaceChildren(...visual.childNodes);
}

function makeFlight(source, rect) {
  const flight = source.cloneNode(true);
  flight.className = 'detail-flying-image';
  flight.querySelectorAll('.order-btn, .stock-badge').forEach((element) => element.remove());
  flight.style.left = `${rect.left}px`;
  flight.style.top = `${rect.top}px`;
  flight.style.width = `${rect.width}px`;
  flight.style.height = `${rect.height}px`;
  productDialog.appendChild(flight);
  return flight;
}

function flyImage(flight, from, to, duration) {
  flight.style.left = `${from.left}px`;
  flight.style.top = `${from.top}px`;
  flight.style.width = `${from.width}px`;
  flight.style.height = `${from.height}px`;
  flight.style.transform = 'none';
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  const scaleX = to.width / from.width;
  const scaleY = to.height / from.height;
  detailAnimation = flight.animate(
    [
      { transform: 'translate(0, 0) scale(1, 1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})` }
    ],
    { duration, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' }
  );
  return detailAnimation.finished.catch(() => undefined);
}

function finishDetailClose() {
  detailFlight?.remove();
  detailFlight = null;
  detailAnimation = null;
  detailSource?.style.removeProperty('opacity');
  dialogVisual.style.visibility = '';
  dialogVisual.replaceChildren();
  productDialog.classList.remove('is-opening', 'is-closing');
  if (productDialog.open) productDialog.close();
  document.body.classList.remove('product-dialog-open');
  const focusTarget = detailSource?.closest('.product-card');
  detailProduct = null;
  detailSource = null;
  detailState = 'closed';
  focusTarget?.focus({ preventScroll: true });
}

async function openProductDetail(product, source, animate) {
  if (detailState !== 'closed') return;
  detailState = animate ? 'opening' : 'open';
  prepareDetail(product, source);
  document.body.classList.add('product-dialog-open');
  if (animate) productDialog.classList.add('is-opening');
  productDialog.showModal();

  if (animate) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    productDialog.classList.remove('is-opening');
  }

  if (!animate) {
    dialogClose.focus();
    return;
  }

  source.style.opacity = '0';
  dialogVisual.style.visibility = 'hidden';
  await new Promise((resolve) => requestAnimationFrame(resolve));
  if (detailState !== 'opening') return;

  detailFlight = makeFlight(source, source.getBoundingClientRect());
  await flyImage(detailFlight, source.getBoundingClientRect(), dialogVisual.getBoundingClientRect(), 400);
  if (detailState !== 'opening') return;
  detailFlight.remove();
  detailFlight = null;
  detailAnimation = null;
  dialogVisual.style.visibility = '';
  detailState = 'open';
  dialogClose.focus();
}

async function closeProductDetail(animate) {
  if (detailState === 'closed' || detailState === 'closing') return;
  const source = detailSource;
  detailState = 'closing';
  productDialog.classList.add('is-closing');

  if (!animate || reduceMotion || !source) {
    finishDetailClose();
    return;
  }

  let from;
  if (detailFlight) {
    from = detailFlight.getBoundingClientRect();
    detailAnimation?.cancel();
  } else {
    from = dialogVisual.getBoundingClientRect();
    detailFlight = makeFlight(source, from);
  }
  dialogVisual.style.visibility = 'hidden';
  await flyImage(detailFlight, from, source.getBoundingClientRect(), 360);
  finishDetailClose();
}

function featuredProducts() {
  const picks = [];
  const representedCategories = new Set();
  const available = allProducts.filter((product) => product.inStock !== false);

  // Lead with variety so this is a considered edit, not merely the first records returned.
  available.forEach((product) => {
    const categoryKey = productCategory(product);
    if (picks.length < 4 && !representedCategories.has(categoryKey)) {
      picks.push(product);
      representedCategories.add(categoryKey);
    }
  });
  available.forEach((product) => {
    if (picks.length < 4 && !picks.includes(product)) picks.push(product);
  });
  return picks;
}

function renderFeatured() {
  if (!featuredGrid) return;
  featuredGrid.innerHTML = '';
  featuredProducts().forEach((product) => featuredGrid.appendChild(buildCard(product)));
}

function renderWithTransition() {
  if (document.startViewTransition) {
    document.startViewTransition(() => render());
  } else {
    render();
  }
}

function syncCategoryControls() {
  document.querySelectorAll('.collection-card').forEach((button) => {
    const isActive = button.dataset.category === currentCategory;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });
  if (catalogueTabs) {
    catalogueTabs.querySelectorAll('.catalogue-tab').forEach((tab) => {
      const isActive = tab.dataset.tabCategory === currentCategory;
      tab.classList.toggle('is-active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });
  }
  if (catalogueReset) {
    catalogueReset.hidden = currentCategory === 'all' && !searchTerm;
  }
}

function renderGroupedShelves() {
  grid.classList.remove('product-grid');
  grid.classList.add('catalogue-shelves');

  const grouped = new Map();
  CATEGORY_ORDER.forEach((key) => grouped.set(key, []));
  allProducts.forEach((product) => {
    const key = productCategory(product);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(product);
  });

  let shelfCount = 0;
  CATEGORY_ORDER.forEach((key) => {
    const items = grouped.get(key) || [];
    if (!items.length) return;
    shelfCount++;

    const shelf = document.createElement('section');
    shelf.className = 'catalogue-shelf';
    shelf.setAttribute('aria-label', CATEGORY_LABELS[key] || key);

    const head = document.createElement('div');
    head.className = 'catalogue-shelf__head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'catalogue-shelf__title';
    const heading = document.createElement('h3');
    heading.textContent = CATEGORY_LABELS[key] || key;
    const count = document.createElement('span');
    count.textContent = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
    titleWrap.append(heading, count);
    head.appendChild(titleWrap);

    if (items.length > 4) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'catalogue-shelf__more';
      more.innerHTML = `View all ${items.length} <span aria-hidden="true">→</span>`;
      more.addEventListener('click', () => {
        currentCategory = key;
        renderWithTransition();
        document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      head.appendChild(more);
    }

    const row = document.createElement('div');
    row.className = 'catalogue-shelf__grid';
    items.slice(0, 4).forEach((product) => row.appendChild(buildCard(product)));

    shelf.append(head, row);
    grid.appendChild(shelf);
  });

  gridCount.textContent = `${shelfCount} categories · ${allProducts.length} products`;
}

function render() {
  grid.innerHTML = '';
  syncCategoryControls();

  if (currentCategory === 'all' && !searchTerm && allProducts.length > 0) {
    renderGroupedShelves();
    return;
  }

  grid.classList.remove('catalogue-shelves');
  grid.classList.add('product-grid');

  const filtered = allProducts.filter(matchesFilters);
  gridCount.textContent = `${CATEGORY_LABELS[currentCategory] || 'All'} · ${filtered.length}`;

  if (filtered.length === 0) {
    const msg = document.createElement('p');
    msg.className = 'status-message';
    msg.textContent = 'No products found.';
    grid.appendChild(msg);
    return;
  }

  filtered.forEach((product) => grid.appendChild(buildCard(product)));
}

function initPantrySpotlight() {
  if (!pantrySpotlight) return;
  const tabs = [...pantrySpotlight.querySelectorAll('[data-spotlight-tab]')];
  const images = [...pantrySpotlight.querySelectorAll('[data-spotlight-img]')];
  const panels = [...pantrySpotlight.querySelectorAll('[data-spotlight-panel]')];
  if (!tabs.length) return;

  const CYCLE_MS = 4000;
  let activeIndex = 0;
  let timerId = null;
  let isPaused = false;
  let inView = false;

  const restartTabProgress = (tab) => {
    tab.classList.remove('is-progressing');
    void tab.offsetWidth;
    if (!isPaused && inView && !reduceMotion) {
      tab.classList.add('is-progressing');
    }
  };

  const stopTimer = () => {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    if (reduceMotion || isPaused || !inView) return;
    timerId = window.setInterval(() => {
      activate((activeIndex + 1) % tabs.length);
    }, CYCLE_MS);
  };

  const activate = (index) => {
    activeIndex = index;
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.classList.toggle('is-active', active);
      tab.classList.remove('is-progressing');
      tab.setAttribute('aria-selected', String(active));
      if (active) restartTabProgress(tab);
    });
    images.forEach((img, i) => {
      const active = i === index;
      img.classList.remove('is-active');
      if (active) {
        void img.offsetWidth;
        img.classList.add('is-active');
      }
    });
    panels.forEach((panel, i) => {
      const active = i === index;
      panel.classList.remove('is-active');
      panel.hidden = !active;
      if (active) {
        void panel.offsetWidth;
        panel.classList.add('is-active');
      }
    });
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activate(Number(tab.dataset.spotlightTab));
      startTimer();
    });
  });

  pantrySpotlight.querySelectorAll('[data-spotlight-category]').forEach((btn) => {
    btn.addEventListener('click', () => showCategory(btn.dataset.spotlightCategory));
  });

  const setPaused = (paused) => {
    isPaused = paused;
    pantrySpotlight.classList.toggle('is-paused', paused);
    if (paused) {
      stopTimer();
    } else {
      startTimer();
    }
  };

  pantrySpotlight.addEventListener('mouseenter', () => setPaused(true));
  pantrySpotlight.addEventListener('mouseleave', () => setPaused(false));
  pantrySpotlight.addEventListener('focusin', () => setPaused(true));
  pantrySpotlight.addEventListener('focusout', (event) => {
    if (!pantrySpotlight.contains(event.relatedTarget)) setPaused(false);
  });

  if (reduceMotion || !('IntersectionObserver' in window)) {
    pantrySpotlight.classList.add('is-entered');
    inView = true;
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        inView = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (!pantrySpotlight.classList.contains('is-entered')) {
            pantrySpotlight.classList.add('is-entered');
            restartTabProgress(tabs[activeIndex]);
          } else if (!isPaused) {
            tabs[activeIndex].classList.add('is-progressing');
          }
          startTimer();
        } else {
          stopTimer();
        }
      });
    },
    { threshold: 0.25 }
  );
  observer.observe(pantrySpotlight);
}

function initProductStories() {
  if (!productStories) return;
  const notes = [...productStories.querySelectorAll('[data-story-note]')];
  const images = [...productStories.querySelectorAll('[data-story-image]')];

  const setActiveStory = (index) => {
    notes.forEach((note, noteIndex) => {
      note.classList.toggle('is-active', noteIndex === index);
      note.classList.toggle('is-past', noteIndex < index);
    });
    images.forEach((image, imageIndex) => {
      image.classList.toggle('is-active', imageIndex === index);
      image.classList.toggle('is-past', imageIndex < index);
    });
  };

  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => {
    const visibleNote = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visibleNote) setActiveStory(Number(visibleNote.target.dataset.storyNote));
  }, { threshold: [0.5], rootMargin: '-15% 0px -15% 0px' });

  notes.forEach((note) => observer.observe(note));
}

async function loadProducts() {
  try {
    const [productsResult, manifestResult] = await Promise.allSettled([
      fetchProductMetadata(),
      fetch('data/product-images.json').then((res) => (res.ok ? res.json() : {}))
    ]);

    const imageManifest = manifestResult.status === 'fulfilled' && manifestResult.value ? manifestResult.value : {};

    if (productsResult.status === 'fulfilled') {
      allProducts = productsResult.value.map((product) => {
        if (!product.imageVersion && imageManifest[product.id]) {
          return { ...product, image: imageManifest[product.id], _needsRemoteImage: false };
        }
        return { ...product, image: null, _needsRemoteImage: true };
      });
    } else {
      const snap = await getDocs(collection(db, 'products'));
      allProducts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    grid.setAttribute('aria-busy', 'false');
    renderFeatured();
    render();
    renderHeaderSuggestions();
    initScrollReveal('.product-card', { stagger: 44 });
  } catch (err) {
    grid.setAttribute('aria-busy', 'false');
    grid.innerHTML = '';
    const msg = document.createElement('p');
    msg.className = 'status-message';
    msg.textContent = 'Could not load products. Please try again shortly.';
    grid.appendChild(msg);
    console.error(err);
  }
}

collectionsScroll.addEventListener('click', (e) => {
  const btn = e.target.closest('.collection-card');
  if (!btn) return;
  currentCategory = btn.dataset.category;
  renderWithTransition();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

if (catalogueTabs) {
  catalogueTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab-category]');
    if (!tab) return;
    currentCategory = tab.dataset.tabCategory;
    if (currentCategory === 'all' && searchTerm) {
      applySearch('');
      return;
    }
    renderWithTransition();
  });
}

if (catalogueReset) {
  catalogueReset.addEventListener('click', () => {
    currentCategory = 'all';
    applySearch('');
  });
}

searchInput.addEventListener('input', (e) => {
  applySearch(e.target.value);
});

function applySearch(value) {
  const query = value.trim();
  searchTerm = query.toLowerCase();
  searchInput.value = query;
  headerSearchInput.value = query;
  render();
}

function closeHeaderSuggestions() {
  headerSearchSuggestions.hidden = true;
}

function renderHeaderSuggestions() {
  const query = headerSearchInput.value.trim().toLowerCase();
  headerSearchSuggestions.replaceChildren();
  if (!query) {
    closeHeaderSuggestions();
    return;
  }

  const matches = allProducts.filter((product) => {
    const searchableText = `${product.name || ''} ${product.brand || ''} ${CATEGORY_LABELS[productCategory(product)] || ''}`.toLowerCase();
    return searchableText.includes(query);
  }).slice(0, 5);

  if (matches.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'header-search-empty';
    empty.textContent = 'No matching products';
    headerSearchSuggestions.appendChild(empty);
  } else {
    matches.forEach((product) => {
      const result = document.createElement('button');
      result.type = 'button';
      result.className = 'header-search-result';
      result.dataset.productId = product.id;
      result.setAttribute('role', 'option');
      const name = document.createElement('span');
      name.textContent = product.name || 'Product';
      const details = document.createElement('small');
      details.textContent = `${CATEGORY_LABELS[productCategory(product)] || 'Others'}${product.price ? ` · ${product.price}` : ''}`;
      result.append(name, details);
      headerSearchSuggestions.appendChild(result);
    });
  }
  headerSearchSuggestions.hidden = false;
}

function showCategory(category) {
  currentCategory = category;
  renderWithTransition();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

headerSearchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applySearch(headerSearchInput.value);
  closeHeaderSuggestions();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

headerSearchInput.addEventListener('input', () => {
  applySearch(headerSearchInput.value);
  renderHeaderSuggestions();
});

headerSearchInput.addEventListener('focus', renderHeaderSuggestions);

headerSearchSuggestions.addEventListener('click', (event) => {
  const result = event.target.closest('[data-product-id]');
  if (!result) return;
  const product = allProducts.find((item) => item.id === result.dataset.productId);
  if (!product) return;
  applySearch(product.name || '');
  closeHeaderSuggestions();
  document.getElementById('products').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

shopMenuToggle.addEventListener('click', () => {
  const isOpen = shopMenuToggle.getAttribute('aria-expanded') === 'true';
  shopMenuToggle.setAttribute('aria-expanded', String(!isOpen));
  shopMenuPanel.hidden = isOpen;
});

shopMenuPanel.addEventListener('click', (event) => {
  const categoryLink = event.target.closest('[data-nav-category]');
  if (!categoryLink) return;
  event.preventDefault();
  shopMenuPanel.hidden = true;
  shopMenuToggle.setAttribute('aria-expanded', 'false');
  showCategory(categoryLink.dataset.navCategory);
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.shop-menu')) {
    shopMenuPanel.hidden = true;
    shopMenuToggle.setAttribute('aria-expanded', 'false');
  }
  if (!event.target.closest('.header-search-wrap')) closeHeaderSuggestions();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  shopMenuPanel.hidden = true;
  shopMenuToggle.setAttribute('aria-expanded', 'false');
  closeHeaderSuggestions();
});

document.getElementById('nav-home').addEventListener('click', (e) => {
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

dialogClose.addEventListener('click', () => closeProductDetail(true));
productDialog.addEventListener('click', (event) => {
  if (event.target === productDialog) closeProductDetail(true);
});
productDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  // Escape is keyboard-initiated, so it closes without a movement transition.
  closeProductDetail(false);
});

detailQuantityDecrease.addEventListener('click', () => {
  detailQuantity = Math.max(1, detailQuantity - 1);
  updateDetailQuantity();
});
detailQuantityIncrease.addEventListener('click', () => {
  detailQuantity += 1;
  updateDetailQuantity();
});
detailAddToCart.addEventListener('click', () => {
  if (!detailProduct) return;
  addToCart(detailProduct, detailQuantity);
  detailAddToCart.textContent = 'Added to cart';
  window.setTimeout(() => { detailAddToCart.textContent = 'Add to cart'; }, 1200);
});

function initCategoryMarquee() {
  if (!collectionsScroll) return;
  const cards = [...collectionsScroll.querySelectorAll('.collection-card')];
  if (cards.length < 4) return;

  const midpoint = Math.ceil(cards.length / 2);
  const rows = [
    { items: cards.slice(0, midpoint), direction: 'left' },
    { items: cards.slice(midpoint), direction: 'right' }
  ];

  collectionsScroll.classList.remove('category-grid');
  collectionsScroll.classList.add('category-marquee');
  collectionsScroll.replaceChildren();

  rows.forEach(({ items, direction }) => {
    const row = document.createElement('div');
    row.className = `category-marquee-row category-marquee-row--${direction}`;

    const track = document.createElement('div');
    track.className = 'category-marquee-track';

    const primaryGroup = document.createElement('div');
    primaryGroup.className = 'category-marquee-group';
    items.forEach((card) => primaryGroup.appendChild(card));

    const cloneGroup = document.createElement('div');
    cloneGroup.className = 'category-marquee-group';
    cloneGroup.setAttribute('aria-hidden', 'true');
    items.forEach((card) => {
      const clone = card.cloneNode(true);
      clone.tabIndex = -1;
      clone.setAttribute('aria-hidden', 'true');
      cloneGroup.appendChild(clone);
    });

    track.append(primaryGroup, cloneGroup);
    row.appendChild(track);
    collectionsScroll.appendChild(row);
  });
}

function initTypingHeading(elementId) {
  const heading = document.getElementById(elementId);
  if (!heading) return;
  const fullText = heading.textContent.trim();
  if (!fullText) return;

  if (reduceMotion || !('IntersectionObserver' in window)) return;

  heading.classList.add('typing-heading');
  heading.setAttribute('aria-label', fullText);
  heading.textContent = '';

  const textSpan = document.createElement('span');
  textSpan.className = 'typing-heading__text';
  const cursor = document.createElement('span');
  cursor.className = 'typing-heading__cursor';
  cursor.setAttribute('aria-hidden', 'true');
  heading.append(textSpan, cursor);

  let started = false;
  const startTyping = () => {
    if (started) return;
    started = true;
    heading.classList.add('is-typing');
    let index = 0;
    const step = () => {
      index += 1;
      textSpan.textContent = fullText.slice(0, index);
      if (index < fullText.length) {
        window.setTimeout(step, 120);
      } else {
        window.setTimeout(() => heading.classList.add('is-done'), 1400);
      }
    };
    window.setTimeout(step, 180);
  };

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        startTyping();
      }
    },
    { threshold: 0.45 }
  );
  observer.observe(heading);
}

updateCartUi();

loadProducts();
initCategoryMarquee();
initTypingHeading('featured-title');
initPantrySpotlight();

// Whole sections contain essential page content. Keep them visible even if a
// browser fails to deliver an observer callback; cards retain the subtle cue.
