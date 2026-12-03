/* ==========================================================
   DOOBA TASTY BLENDS - script.js (Stage 1)
   Sections: 1 Settings  2 Helpers  3 Shop settings  4 Menu
   5 Basket  6 Checkout + WhatsApp  7 Login  8 Owner products
   9 Owner categories  10 Weekly special  11 Orders  12 Start
========================================================== */


/* ---------- 1. SUPABASE AND SHOP CONFIGURATION ---------- */

const SUPABASE_URL = "https://ydzsvrdjjttwlvhhebvp.supabase.co";
const SUPABASE_KEY = "sb_publishable_PQFqH-EFOmJ80MBxXUVVpA_pUnxs-uO";
const WHATSAPP_NUMBER = "2348126380418";        // change the WhatsApp number here only
const IMAGE_BUCKET = "product-images";          // Supabase Storage bucket
const SET_PASSWORD_PAGE = "set-password.html";  // page opened by reset-password emails
const LOGO_PATH = "assets/logo.png";            // your logo (used on food cards with no photo)

if (!window.supabase) {
  alert("Supabase library did not load. Check index.html.");
  throw new Error("Supabase library missing.");
}

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: window.sessionStorage, // login is kept for this browser tab only
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

const DEFAULT_SETTINGS = {
  kitchen_open: true,
  delivery_enabled: true,
  pickup_enabled: true,
  delivery_fee: 1000,
  hero_title: "Special Menu of the Week",
  hero_subtitle: "Fresh this week. Gone when it's gone.",
  hero_image_url: ""
};

const ORDER_STATUSES = ["pending", "confirmed", "preparing", "ready", "completed", "cancelled"];
const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const state = {
  products: [], categories: [], cart: [], orders: [],
  settings: { ...DEFAULT_SETTINGS },
  activeCategory: "All", search: "",
  user: null, profile: null
};


/* ---------- 2. SMALL HELPERS ---------- */

const $ = selector => document.querySelector(selector);

function escapeHTML(value = "") {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
  return String(value).replace(/[&<>"']/g, c => map[c]);
}

function formatMoney(amount) {
  return "₦" + Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 0, maximumFractionDigits: 2
  });
}

const newId = () => crypto.randomUUID();

function setHidden(element, hidden) {
  if (element) element.hidden = hidden;
}

function notify(message, type = "success") {
  const box = $("#notification-container");
  if (!box) { console.log(message); return; }
  const note = document.createElement("div");
  note.className = `alert alert-${type === "error" ? "danger" : "warning"} py-2 mb-2 shadow-sm`;
  note.textContent = message;
  box.appendChild(note);
  setTimeout(() => note.remove(), 4500);
}

// Upload a picture to Supabase Storage and return its public address.
async function uploadImage(file, folder) {
  const extension = IMAGE_TYPES[file.type];
  if (!extension) throw new Error("Please use a JPG, PNG or WebP picture.");
  if (file.size > 5 * 1024 * 1024) throw new Error("The picture must be smaller than 5 MB.");
  const path = `${folder}/${newId()}.${extension}`;
  const { error } = await db.storage.from(IMAGE_BUCKET).upload(path, file, {
    cacheControl: "3600", upsert: false
  });
  if (error) throw error;
  return db.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

// Delete an old picture from Storage. It never stops the main action if it fails.
async function removeStoredImage(url) {
  try {
    const marker = `/${IMAGE_BUCKET}/`;
    const index = (url || "").indexOf(marker);
    if (index < 0) return;
    const path = decodeURIComponent(url.slice(index + marker.length).split("?")[0]);
    await db.storage.from(IMAGE_BUCKET).remove([path]);
  } catch (error) {
    console.warn("Old picture was not removed:", error);
  }
}


/* ---------- 3. SHOP SETTINGS ---------- */

async function loadSettings() {
  const { data, error } = await db.from("shop_settings").select("key, value");
  if (error) throw error;
  state.settings = { ...DEFAULT_SETTINGS };
  (data || []).forEach(row => {
    if (row.key in DEFAULT_SETTINGS) state.settings[row.key] = row.value;
  });
}

async function saveSettings(changes) {
  const rows = Object.entries(changes).map(([key, value]) => ({
    key, value, updated_at: new Date().toISOString()
  }));
  const { error } = await db.from("shop_settings").upsert(rows, { onConflict: "key" });
  if (error) throw error;
  Object.assign(state.settings, changes);
}

// Show kitchen, delivery and pickup information to customers.
function displayShopStatus() {
  const s = state.settings;
  const set = (selector, text) => { const el = $(selector); if (el) el.textContent = text; };
  set("#kitchen-status-text", s.kitchen_open ? "Kitchen is open" : "Kitchen is closed");
  set("#delivery-status-text", s.delivery_enabled ? "Delivery available" : "Delivery unavailable");
  set("#pickup-status-text", s.pickup_enabled ? "Pickup available" : "Pickup unavailable");
  set("#delivery-fee-display", formatMoney(s.delivery_fee));

  // Only allow the order types that are switched on.
  const orderType = $("#order-type");
  if (orderType) {
    [...orderType.options].forEach(option => {
      option.disabled = !(s[option.value + "_enabled"]);
    });
    if (orderType.selectedOptions[0]?.disabled) {
      const firstOk = [...orderType.options].find(o => !o.disabled);
      if (firstOk) orderType.value = firstOk.value;
    }
  }
  updateAddressFields();
  displayHero();
  displayCart();
}

// Show the Special Menu of the Week headline and banner.
function displayHero() {
  const s = state.settings;
  const title = $("#hero-title"), subtitle = $("#hero-subtitle"), image = $("#hero-image");
  if (title) title.textContent = s.hero_title || DEFAULT_SETTINGS.hero_title;
  if (subtitle) subtitle.textContent = s.hero_subtitle || "";
  if (image && s.hero_image_url) {
    image.style.display = "";
    image.src = s.hero_image_url;
  }
}


/* ---------- 4. CUSTOMER MENU ---------- */

async function loadCategories() {
  const { data, error } = await db.from("categories").select("*")
    .order("sort_order", { ascending: true }).order("name", { ascending: true });
  if (error) throw error;
  state.categories = data || [];
  displayCategoryFilters();
  displayCategorySelects();
  displayOwnerCategories();
}

async function loadProducts() {
  const { data, error } = await db.from("products").select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  state.products = data || [];
  displayProducts();
  displayOwnerProducts();
  const count = $("#active-menu-items");
  if (count) count.textContent = state.products.filter(p => p.available).length;
}

// Pick a Bootstrap icon for a category name. Unknown names get a star.
function categoryIcon(name) {
  const text = String(name || "").toLowerCase();
  if (text === "all") return "bi-grid";
  const icons = [
    ["parfait", "bi-cup-straw"], ["juice", "bi-cup-straw"], ["smoothie", "bi-cup-straw"],
    ["drink", "bi-cup-straw"], ["shawarma", "bi-fire"], ["meat", "bi-fire"],
    ["pizza", "bi-pie-chart"], ["pastr", "bi-basket2"], ["cake", "bi-cake2"],
    ["dessert", "bi-cake2"], ["snack", "bi-bag"], ["food", "bi-egg-fried"]
  ];
  const match = icons.find(([word]) => text.includes(word));
  return match ? match[1] : "bi-stars";
}

function displayCategoryFilters() {
  const box = $("#category-filters");
  if (!box) return;
  const names = ["All", ...state.categories.map(c => c.name)];
  box.innerHTML = names.map(name => `
    <button type="button" data-action="filter" data-id="${escapeHTML(name)}"
      class="btn btn-sm ${state.activeCategory === name ? "btn-warning" : "btn-outline-dark"}">
      <i class="bi ${categoryIcon(name)}"></i> ${escapeHTML(name)}
    </button>`).join("");
}

function displayCategorySelects() {
  ["#product-category", "#edit-product-category"].forEach(selector => {
    const select = $(selector);
    if (!select) return;
    const previous = select.value;
    select.innerHTML = `<option value="">Choose a category</option>` +
      state.categories.map(c => `<option value="${escapeHTML(c.name)}">${escapeHTML(c.name)}</option>`).join("");
    if (state.categories.some(c => c.name === previous)) select.value = previous;
  });
}

function productCardHTML(product) {
  const image = product.image_url
    ? `<img class="product-card-image" src="${escapeHTML(product.image_url)}" alt="${escapeHTML(product.name)}" loading="lazy">`
    : `<div class="product-card-placeholder"><img src="${LOGO_PATH}" alt=""></div>`;
  return `
    <article class="product-card card h-100 border-0">
      ${image}
      <div class="product-card-content card-body d-flex flex-column">
        <p class="product-category small mb-1"><i class="bi ${categoryIcon(product.category)}"></i> ${escapeHTML(product.category || "")}</p>
        <h3 class="h5">${escapeHTML(product.name)}</h3>
        <p class="flex-grow-1">${escapeHTML(product.description || "")}</p>
        <p class="product-price"><i class="bi bi-tag-fill"></i> ${formatMoney(product.price)}</p>
        <button type="button" class="add-to-cart-btn btn btn-warning" data-action="add" data-id="${escapeHTML(product.id)}">
          <i class="bi bi-basket3"></i> Add to basket
        </button>
      </div>
    </article>`;
}

function displayProducts() {
  const list = $("#product-list");
  const term = state.search.toLowerCase();
  if (list) {
    const shown = state.products.filter(p =>
      p.available &&
      (state.activeCategory === "All" || p.category === state.activeCategory) &&
      `${p.name} ${p.category || ""} ${p.description || ""}`.toLowerCase().includes(term));
    list.innerHTML = shown.length
      ? shown.map(p => `<div class="col">${productCardHTML(p)}</div>`).join("")
      : `<p class="empty-message">No products found. Please check again soon.</p>`;
    list.classList.add("row", "row-cols-1", "row-cols-sm-2", "row-cols-lg-3", "g-3");
  }

  const specials = $("#weekly-specials-list");
  if (specials) {
    const items = state.products.filter(p => p.available && p.is_weekly_special);
    specials.innerHTML = items.length
      ? items.map(p => `<div class="col-12 col-sm-6 col-lg-4">${productCardHTML(p)}</div>`).join("")
      : `<p class="text-muted">This week's specials will appear here soon.</p>`;
  }
}

$("#menu-search")?.addEventListener("input", event => {
  state.search = event.target.value.trim();
  displayProducts();
});

$("#clear-menu-search")?.addEventListener("click", () => {
  const search = $("#menu-search");
  if (search) search.value = "";
  state.search = "";
  displayProducts();
});


/* ---------- 5. SHOPPING BASKET ---------- */

function addToCart(productId) {
  const product = state.products.find(p => p.id === productId);
  if (!product || !product.available) return notify("This item is unavailable.", "error");
  const line = state.cart.find(item => item.productId === productId);
  if (line) line.quantity += 1;
  else state.cart.push({ productId, name: product.name, price: Number(product.price), quantity: 1 });
  displayCart();
  notify("Added to basket!");
}

function changeQuantity(productId, change) {
  const line = state.cart.find(item => item.productId === productId);
  if (!line) return;
  line.quantity += change;
  if (line.quantity <= 0) state.cart = state.cart.filter(item => item.productId !== productId);
  displayCart();
}

function removeFromCart(productId) {
  state.cart = state.cart.filter(item => item.productId !== productId);
  displayCart();
}

function calculateTotals(items = state.cart) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const isDelivery = $("#order-type")?.value === "delivery" && state.settings.delivery_enabled;
  const deliveryFee = isDelivery && items.length ? Number(state.settings.delivery_fee || 0) : 0;
  return { subtotal, deliveryFee, total: subtotal + deliveryFee };
}

function displayCart() {
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  ["#cart-count", "#cart-count-large"].forEach(selector => {
    const el = $(selector);
    if (el) el.textContent = count;
  });

  const box = $("#cart-items");
  if (box) {
    box.innerHTML = state.cart.length ? state.cart.map(item => `
      <div class="cart-item d-flex justify-content-between align-items-center gap-2 mb-2">
        <div>
          <strong>${escapeHTML(item.name)}</strong><br>
          <small>${formatMoney(item.price)} each</small>
        </div>
        <div class="cart-item-controls d-flex align-items-center gap-1">
          <button type="button" class="btn btn-sm btn-outline-dark" data-action="minus" data-id="${escapeHTML(item.productId)}" aria-label="Fewer">-</button>
          <span>${item.quantity}</span>
          <button type="button" class="btn btn-sm btn-outline-dark" data-action="plus" data-id="${escapeHTML(item.productId)}" aria-label="More">+</button>
          <button type="button" class="btn btn-sm btn-outline-danger" data-action="remove" data-id="${escapeHTML(item.productId)}">Remove</button>
        </div>
        <strong>${formatMoney(item.price * item.quantity)}</strong>
      </div>`).join("") : "<p>Your basket is empty.</p>";
  }

  const totals = calculateTotals();
  const set = (selector, value) => { const el = $(selector); if (el) el.textContent = formatMoney(value); };
  set("#subtotal", totals.subtotal);
  set("#delivery-fee", totals.deliveryFee);
  set("#order-total", totals.total);
}

function updateAddressFields() {
  const isDelivery = $("#order-type")?.value === "delivery";
  setHidden($("#delivery-address-container"), !isDelivery);
  setHidden($("#delivery-landmark-container"), !isDelivery);
  const address = $("#delivery-address");
  if (address) address.required = isDelivery;
}

$("#order-type")?.addEventListener("change", () => {
  updateAddressFields();
  displayCart();
});


/* ---------- 6. CHECKOUT AND WHATSAPP ---------- */

$("#checkout-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;

  if (state.cart.length === 0) return notify("Your basket is empty.", "error");

  const customerName = $("#customer-name").value.trim();
  const customerPhone = $("#customer-phone").value.trim();
  const fulfillment = $("#order-type").value;
  const address = $("#delivery-address").value.trim();
  const landmark = $("#delivery-landmark").value.trim();
  const note = $("#order-note").value.trim();

  if (!customerName) return notify("Please enter your name.", "error");
  if (!/^\+?[0-9\s-]{10,16}$/.test(customerPhone)) return notify("Please enter a valid phone number.", "error");
  if (fulfillment === "delivery" && !address) return notify("Please enter your delivery address.", "error");

  // Open WhatsApp's tab now so the browser does not block it later.
  const whatsappTab = window.open("about:blank", "_blank");
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;

  try {
    // Check the latest settings and prices straight from the database.
    await loadSettings();
    displayShopStatus();
    if (!state.settings.kitchen_open) throw new Error("Sorry, the kitchen is closed right now.");
    if (!state.settings[fulfillment + "_enabled"]) {
      throw new Error(fulfillment === "delivery" ? "Delivery is not available right now." : "Pickup is not available right now.");
    }

    const ids = state.cart.map(item => item.productId);
    const { data: fresh, error: freshError } = await db.from("products")
      .select("id, name, price, available").in("id", ids);
    if (freshError) throw freshError;

    const items = [];
    let pricesChanged = false;
    for (const line of state.cart) {
      const product = (fresh || []).find(p => p.id === line.productId);
      if (!product || !product.available) throw new Error(`${line.name} is no longer available. Please remove it.`);
      if (Number(product.price) !== line.price) { line.price = Number(product.price); pricesChanged = true; }
      items.push({ productId: product.id, name: product.name, price: Number(product.price), quantity: line.quantity });
    }
    if (pricesChanged) {
      displayCart();
      throw new Error("Some prices changed. Please check your basket and order again.");
    }

    const totals = calculateTotals(items);
    const orderId = newId();
    const reference = orderId.slice(0, 8).toUpperCase();
    const fullAddress = fulfillment === "delivery" ? `${address}${landmark ? " - " + landmark : ""}` : "";

    // Save the order first. WhatsApp only opens after this works.
    const { error } = await db.from("orders").insert([{
      id: orderId, customer_name: customerName, phone: customerPhone,
      address: fullAddress, fulfillment, items,
      subtotal: totals.subtotal, delivery_fee: totals.deliveryFee, total: totals.total,
      status: "pending", note
    }]);
    if (error) throw error;

    const lines = items.map(i => `${i.name} x ${i.quantity} @ ${formatMoney(i.price)} = ${formatMoney(i.price * i.quantity)}`).join("\n");
    const message = [
      "*Dooba Tasty Blends*",
      `Order reference: ${reference}`,
      "",
      `Name: ${customerName}`,
      `Phone: ${customerPhone}`,
      `Type: ${fulfillment === "delivery" ? "Delivery" : "Pickup"}`,
      fulfillment === "delivery" ? `Address: ${address}\nLandmark: ${landmark || "None"}` : "",
      "",
      "ORDER:",
      lines,
      "",
      `Subtotal: ${formatMoney(totals.subtotal)}`,
      `Delivery fee: ${formatMoney(totals.deliveryFee)}`,
      `TOTAL: ${formatMoney(totals.total)}`,
      "",
      `Note: ${note || "None"}`
    ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");

    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
    if (whatsappTab && !whatsappTab.closed) whatsappTab.location.href = url;
    else window.location.href = url;

    state.cart = [];
    form.reset();
    displayShopStatus();
    notify("Order saved! Press Send in WhatsApp to finish.");

  } catch (error) {
    console.error("Order error:", error);
    if (whatsappTab && !whatsappTab.closed) whatsappTab.close();
    notify(error.message || "Your order could not be saved. Please try again.", "error");
  } finally {
    button.disabled = false;
  }
});


/* ---------- 7. LOGIN, LOGOUT AND PASSWORD RESET ---------- */

const isOwner = () => state.profile?.role === "owner";
const canManage = () => ["owner", "manager"].includes(state.profile?.role);
const canViewOrders = () => ["owner", "manager", "staff"].includes(state.profile?.role);

async function loadUserProfile(user) {
  state.user = user;
  state.profile = null;
  if (!user) return null;
  const { data, error } = await db.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (error) { console.error(error); return null; }
  state.profile = data;
  return data;
}

function showOwnerKitchen() {
  const signedIn = Boolean(state.user && state.profile);
setHidden($("#staff-management-section"), !isOwner());
  setHidden($("#owner-login-section"), signedIn);
  setHidden($("#owner-dashboard"), !signedIn);
  const status = $("#owner-status-text");
  if (status) status.textContent = signedIn ? `Signed in as ${state.profile.role}` : "Please sign in";
  setHidden($("#owner-sign-out"), !signedIn);

  // Staff see orders only. Hide the management cards from them.
  ["#hero-form", "#save-shop-settings", "#add-product-form", "#add-category-form", "#owner-product-list"].forEach(selector => {
    const card = $(selector)?.closest(".col-lg-6, .col-12");
    setHidden(card, signedIn && !canManage());
  });
}

$("#open-owner-kitchen")?.addEventListener("click", async () => {
  setHidden($("#owner-kitchen"), false);
  setHidden($("#customer-site"), true);
  const { data } = await db.auth.getSession();
  if (data.session?.user && await loadUserProfile(data.session.user)) {
    await refreshOwnerDashboard();
  }
  showOwnerKitchen();
  window.scrollTo({ top: 0 });
});

$("#back-to-menu")?.addEventListener("click", () => {
  setHidden($("#owner-kitchen"), true);
  setHidden($("#customer-site"), false);
  window.scrollTo({ top: 0 });
});

$("#owner-login-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const email = $("#owner-email").value.trim();
  const password = $("#owner-password").value;
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!(await loadUserProfile(data.user))) {
      await db.auth.signOut();
      throw new Error("This account has no Dooba profile. Please contact the owner.");
    }
    $("#owner-password").value = "";
    await refreshOwnerDashboard();
    showOwnerKitchen();
    notify("Welcome back!");
  } catch (error) {
    notify(error.message || "Sign in failed.", "error");
  } finally {
    button.disabled = false;
  }
});

$("#owner-sign-out")?.addEventListener("click", async () => {
  await db.auth.signOut();
  state.user = null; state.profile = null; state.orders = [];
  showOwnerKitchen();
  notify("You have signed out.");
});

$("#forgot-password-link")?.addEventListener("click", () => {
  const form = $("#forgot-password-form");
  setHidden(form, !form.hidden);
});

$("#forgot-password-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const email = $("#forgot-email").value.trim();
  // The link opens set-password.html in the same folder as this page.
  const redirectTo = new URL(SET_PASSWORD_PAGE, window.location.href).href.split("#")[0];
  await db.auth.resetPasswordForEmail(email, { redirectTo });
  // Same message every time, so nobody can find out which emails have accounts.
  notify("If that email has an account, a reset link is on its way.");
  event.currentTarget.reset();
});


/* ---------- 8. OWNER: PRODUCTS AND PICTURES ---------- */

function displayOwnerProducts() {
  const box = $("#owner-product-list");
  if (!box) return;
  if (!canManage()) { box.innerHTML = ""; return; }
  box.innerHTML = state.products.length ? state.products.map(p => `
    <div class="owner-product-item d-flex flex-wrap align-items-center gap-3 border-bottom py-2">
      ${p.image_url ? `<img src="${escapeHTML(p.image_url)}" alt="" class="owner-product-image" style="width:56px;height:56px;object-fit:cover;border-radius:8px;">` : ""}
      <div class="flex-grow-1">
        <strong>${escapeHTML(p.name)}</strong>
        ${p.is_weekly_special ? `<span class="badge text-bg-warning">Weekly special</span>` : ""}<br>
        <small>${escapeHTML(p.category || "No category")} · ${formatMoney(p.price)} · ${p.available ? "Available" : "Unavailable"}</small>
      </div>
      <div class="d-flex gap-1">
        <button type="button" class="btn btn-sm btn-outline-dark" data-action="edit-product" data-id="${escapeHTML(p.id)}">Edit</button>
        <button type="button" class="btn btn-sm btn-outline-dark" data-action="toggle-product" data-id="${escapeHTML(p.id)}">${p.available ? "Make unavailable" : "Make available"}</button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete-product" data-id="${escapeHTML(p.id)}">Delete</button>
      </div>
    </div>`).join("") : "<p>No products yet.</p>";
}

$("#add-product-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!canManage()) return notify("You do not have permission.", "error");
  const form = event.currentTarget;
  const name = $("#product-name").value.trim();
  const price = Number($("#product-price").value);
  const category = $("#product-category").value;
  if (!name || !category || !Number.isFinite(price) || price < 0) {
    return notify("Please enter a name, category and a valid price.", "error");
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const file = $("#product-photo").files[0];
    const image_url = file ? await uploadImage(file, "products") : "";
    const { error } = await db.from("products").insert([{
      id: newId(), name, price, category,
      description: $("#product-description").value.trim(),
      image_url, available: true,
      is_weekly_special: $("#product-weekly-special").checked
    }]);
    if (error) throw error;
    form.reset();
    await loadProducts();
    notify("Product added!");
  } catch (error) {
    notify(error.message || "Could not add the product.", "error");
  } finally {
    button.disabled = false;
  }
});

function openEditProduct(productId) {
  const p = state.products.find(item => item.id === productId);
  if (!p) return;
  displayCategorySelects();
  $("#edit-product-id").value = p.id;
  $("#edit-product-name").value = p.name || "";
  $("#edit-product-price").value = p.price;
  $("#edit-product-category").value = p.category || "";
  $("#edit-product-description").value = p.description || "";
  $("#edit-product-photo").value = "";
  $("#edit-product-available").checked = Boolean(p.available);
  $("#edit-product-weekly-special").checked = Boolean(p.is_weekly_special);
  bootstrap.Modal.getOrCreateInstance($("#edit-product-modal")).show();
}

$("#edit-product-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!canManage()) return notify("You do not have permission.", "error");
  const id = $("#edit-product-id").value;
  const old = state.products.find(item => item.id === id);
  const price = Number($("#edit-product-price").value);
  if (!old || !Number.isFinite(price) || price < 0) return notify("Please enter a valid price.", "error");
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const changes = {
      name: $("#edit-product-name").value.trim(),
      price,
      category: $("#edit-product-category").value,
      description: $("#edit-product-description").value.trim(),
      available: $("#edit-product-available").checked,
      is_weekly_special: $("#edit-product-weekly-special").checked
    };
    const file = $("#edit-product-photo").files[0];
    if (file) changes.image_url = await uploadImage(file, "products");
    const { error } = await db.from("products").update(changes).eq("id", id);
    if (error) throw error;
    if (file && old.image_url) await removeStoredImage(old.image_url);
    bootstrap.Modal.getOrCreateInstance($("#edit-product-modal")).hide();
    await loadProducts();
    notify("Product updated!");
  } catch (error) {
    notify(error.message || "Could not update the product.", "error");
  } finally {
    button.disabled = false;
  }
});

async function toggleProduct(productId) {
  const p = state.products.find(item => item.id === productId);
  if (!p || !canManage()) return;
  const { error } = await db.from("products").update({ available: !p.available }).eq("id", productId);
  if (error) return notify("Could not update the product.", "error");
  await loadProducts();
}

async function deleteProduct(productId) {
  const p = state.products.find(item => item.id === productId);
  if (!p || !canManage()) return;
  if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
  const { error } = await db.from("products").delete().eq("id", productId);
  if (error) return notify("Could not delete the product.", "error");
  await removeStoredImage(p.image_url);
  await loadProducts();
  notify("Product deleted.");
}


/* ---------- 9. OWNER: CATEGORIES AND SHOP SETTINGS ---------- */

function displayOwnerCategories() {
  const box = $("#owner-category-list");
  if (!box) return;
  if (!canManage()) { box.innerHTML = ""; return; }
  box.innerHTML = state.categories.length ? state.categories.map(c => `
    <div class="owner-category-item d-flex justify-content-between align-items-center border-bottom py-2">
      <span>${escapeHTML(c.name)}</span>
      <span class="d-flex gap-1">
        <button type="button" class="btn btn-sm btn-outline-dark" data-action="rename-category" data-id="${escapeHTML(c.id)}">Rename</button>
        <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete-category" data-id="${escapeHTML(c.id)}">Delete</button>
      </span>
    </div>`).join("") : "<p>No categories yet.</p>";
}

$("#add-category-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!canManage()) return notify("You do not have permission.", "error");
  const name = $("#new-category-name").value.trim();
  if (!name) return notify("Enter a category name.", "error");
  if (state.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) {
    return notify("This category already exists.", "error");
  }
  const { error } = await db.from("categories").insert([{
    id: newId(), name, sort_order: state.categories.length
  }]);
  if (error) return notify("Could not add the category.", "error");
  event.currentTarget.reset();
  await loadCategories();
  notify("Category added!");
});

async function renameCategory(categoryId) {
  const category = state.categories.find(c => c.id === categoryId);
  if (!category || !canManage()) return;
  const name = (prompt("New name for this category:", category.name) || "").trim();
  if (!name || name === category.name) return;
  if (state.categories.some(c => c.id !== categoryId && c.name.toLowerCase() === name.toLowerCase())) {
    return notify("That name is already used.", "error");
  }
  const { error } = await db.from("categories").update({ name }).eq("id", categoryId);
  if (error) return notify("Could not rename the category.", "error");
  // Products remember the category by name, so update them too.
  await db.from("products").update({ category: name }).eq("category", category.name);
  if (state.activeCategory === category.name) state.activeCategory = name;
  await loadCategories();
  await loadProducts();
  notify("Category renamed.");
}

async function deleteCategory(categoryId) {
  const category = state.categories.find(c => c.id === categoryId);
  if (!category || !canManage()) return;
  if (state.products.some(p => p.category === category.name)) {
    return notify("Move or delete the products in this category first.", "error");
  }
  if (!confirm(`Delete the category "${category.name}"?`)) return;
  const { error } = await db.from("categories").delete().eq("id", categoryId);
  if (error) return notify("Could not delete the category.", "error");
  if (state.activeCategory === category.name) state.activeCategory = "All";
  await loadCategories();
  notify("Category deleted.");
}

function displayOwnerSettings() {
  const s = state.settings;
  $("#kitchen-open-toggle").checked = Boolean(s.kitchen_open);
  $("#delivery-enabled-toggle").checked = Boolean(s.delivery_enabled);
  $("#pickup-enabled-toggle").checked = Boolean(s.pickup_enabled);
  $("#owner-delivery-fee").value = Number(s.delivery_fee || 0);
  $("#hero-title-input").value = s.hero_title || "";
  $("#hero-subtitle-input").value = s.hero_subtitle || "";
}

$("#save-shop-settings")?.addEventListener("click", async () => {
  if (!canManage()) return notify("You do not have permission.", "error");
  const fee = Number($("#owner-delivery-fee").value || 0);
  if (!Number.isFinite(fee) || fee < 0) return notify("Enter a valid delivery fee.", "error");
  try {
    await saveSettings({
      kitchen_open: $("#kitchen-open-toggle").checked,
      delivery_enabled: $("#delivery-enabled-toggle").checked,
      pickup_enabled: $("#pickup-enabled-toggle").checked,
      delivery_fee: fee
    });
    displayShopStatus();
    notify("Settings saved!");
  } catch (error) {
    notify(error.message || "Could not save settings.", "error");
  }
});


/* ---------- 10. OWNER: SPECIAL MENU OF THE WEEK ---------- */

$("#hero-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!canManage()) return notify("You do not have permission.", "error");
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const changes = {
      hero_title: $("#hero-title-input").value.trim() || DEFAULT_SETTINGS.hero_title,
      hero_subtitle: $("#hero-subtitle-input").value.trim()
    };
    const file = $("#hero-image-file").files[0];
    const oldImage = state.settings.hero_image_url;
    if (file) changes.hero_image_url = await uploadImage(file, "hero");
    await saveSettings(changes);
    if (file && oldImage) await removeStoredImage(oldImage);
    $("#hero-image-file").value = "";
    displayHero();
    notify("Weekly special saved!");
  } catch (error) {
    notify(error.message || "Could not save the weekly special.", "error");
  } finally {
    button.disabled = false;
  }
});


/* ---------- 11. ORDERS, STATISTICS AND CSV ---------- */

async function loadOrders() {
  if (!canViewOrders()) { state.orders = []; return; }
  const { data, error } = await db.from("orders").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  state.orders = data || [];
  displayOrders();
  const count = $("#recorded-orders"), sales = $("#estimated-sales");
  if (count) count.textContent = state.orders.length;
  if (sales) {
    sales.textContent = formatMoney(state.orders
      .filter(o => o.status !== "cancelled")
      .reduce((sum, o) => sum + Number(o.total || 0), 0));
  }
}

function displayOrders() {
  const box = $("#owner-order-list");
  if (!box) return;
  box.innerHTML = state.orders.length ? state.orders.map(o => {
    const items = (Array.isArray(o.items) ? o.items : []).map(i =>
      `<li>${escapeHTML(i.name)} × ${Number(i.quantity)} (${formatMoney(i.price)})</li>`).join("");
    return `
      <article class="owner-order-card border rounded p-3 mb-3">
        <div class="d-flex justify-content-between flex-wrap gap-2">
          <strong>Order ${escapeHTML(String(o.id).slice(0, 8).toUpperCase())}</strong>
          <small>${o.created_at ? escapeHTML(new Date(o.created_at).toLocaleString()) : ""}</small>
        </div>
        <p class="mb-1"><strong>${escapeHTML(o.customer_name || "")}</strong> · ${escapeHTML(o.phone || "")}</p>
        <p class="mb-1">${escapeHTML(o.fulfillment || "")}${o.address ? " · " + escapeHTML(o.address) : ""}</p>
        <ul class="mb-1">${items}</ul>
        <p class="mb-1">Subtotal ${formatMoney(o.subtotal)} · Delivery ${formatMoney(o.delivery_fee)} · <strong>Total ${formatMoney(o.total)}</strong></p>
        ${o.note ? `<p class="mb-1">Note: ${escapeHTML(o.note)}</p>` : ""}
        <label class="small">Status
          <select class="form-select form-select-sm d-inline-block w-auto" data-order-status="${escapeHTML(o.id)}">
            ${ORDER_STATUSES.map(s => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s[0].toUpperCase() + s.slice(1)}</option>`).join("")}
          </select>
        </label>
      </article>`;
  }).join("") : "<p>No orders yet.</p>";
}

async function updateOrderStatus(orderId, status) {
  if (!canViewOrders() || !ORDER_STATUSES.includes(status)) return;
  const { error } = await db.from("orders").update({ status }).eq("id", orderId);
  if (error) { notify("Could not update the order.", "error"); return loadOrders(); }
  await loadOrders();
  notify("Order status updated.");
}

$("#export-orders")?.addEventListener("click", () => {
  if (!canViewOrders() || state.orders.length === 0) return notify("There are no orders to export.", "error");
  const headers = ["Order ID", "Customer", "Phone", "Address", "Type", "Items", "Subtotal", "Delivery fee", "Total", "Status", "Date", "Note"];
  // A leading ' stops spreadsheets from running text that starts with = + - @
  const cell = value => {
    let text = String(value ?? "");
    if (/^[=+\-@]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const rows = state.orders.map(o => [
    o.id, o.customer_name, o.phone, o.address, o.fulfillment,
    (Array.isArray(o.items) ? o.items : []).map(i => `${i.name} x ${i.quantity}`).join("; "),
    o.subtotal, o.delivery_fee, o.total, o.status, o.created_at, o.note
  ]);
  const csv = [headers, ...rows].map(row => row.map(cell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "dooba-orders.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

$("#clear-order-log")?.addEventListener("click", () => {
  notify("Orders are never deleted here, to protect your business records.");
});


/* ---------- BUTTON CLICKS FOR ITEMS DRAWN BY JAVASCRIPT ---------- */

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const id = button.dataset.id;
  const actions = {
    filter: () => { state.activeCategory = id; displayCategoryFilters(); displayProducts(); },
    add: () => addToCart(id),
    minus: () => changeQuantity(id, -1),
    plus: () => changeQuantity(id, 1),
    remove: () => removeFromCart(id),
    "edit-product": () => openEditProduct(id),
    "toggle-product": () => toggleProduct(id),
    "delete-product": () => deleteProduct(id),
    "rename-category": () => renameCategory(id),
    "delete-category": () => deleteCategory(id)
  };
  actions[button.dataset.action]?.();
});

document.addEventListener("change", event => {
  const select = event.target.closest("[data-order-status]");
  if (select) updateOrderStatus(select.dataset.orderStatus, select.value);
});


/* ---------- 12. START THE WEBSITE ---------- */


async function refreshOwnerDashboard() {
  if (!state.user || !state.profile) return;
  try {
    await loadSettings();
    displayShopStatus();
    displayOwnerSettings();
    await loadCategories();
    await loadProducts();
    await loadOrders();

    // Load team members only when the signed-in user is the owner.
    if (isOwner()) {
      await loadStaff();
    }

  } catch (error) {
    console.error("Dashboard error:", error);
    notify("Some dashboard information could not be loaded.", "error");
  }
}


async function initDooba() {
  // Each step is separate, so one problem does not stop the whole page.
  try { await loadSettings(); } catch (e) { console.error("Settings:", e); }
  displayShopStatus();
  try { await loadCategories(); } catch (e) { console.error("Categories:", e); }
  try { await loadProducts(); } catch (e) {
    console.error("Products:", e);
    notify("The menu could not be loaded. Please refresh.", "error");
  }
  displayCart();

  // Restore an existing login in this browser tab.
  const { data } = await db.auth.getSession();
  if (data.session?.user) {
    if (await loadUserProfile(data.session.user)) await refreshOwnerDashboard();
  }
  showOwnerKitchen();

  // Links like index.html#owner-kitchen (from the password page) open Owner Kitchen.
  if (window.location.hash === "#owner-kitchen") $("#open-owner-kitchen")?.click();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDooba, { once: true });
} else {
  initDooba();
}


async function loadStaff() {
  const staffList = $("#staff-list");
  if (!staffList || !isOwner()) return;

  staffList.innerHTML = `<p class="text-muted">Loading team members...</p>`;

  const { data, error } = await db.functions.invoke("manage-staff2", {
    body: { action: "list" }
  });

  if (error || !data?.success) {
    console.error("Staff loading error:", error || data);
    staffList.innerHTML =
      `<p class="text-danger">Could not load team members.</p>`;
    return;
  }

  const team = data.team || [];

  if (!team.length) {
    staffList.innerHTML =
      `<p class="text-muted">No staff members have been added yet.</p>`;
    return;
  }

  staffList.innerHTML = team.map(member => `
    <div class="border rounded p-3 mb-3">
      <strong>${escapeHTML(member.full_name || "Team member")}</strong>
      <div class="small text-muted">${escapeHTML(member.email || "")}</div>

      <div class="d-flex flex-wrap gap-2 align-items-center mt-3">
        <select class="form-select form-select-sm w-auto"
          data-staff-role="${escapeHTML(member.id)}">
          <option value="staff" ${member.role === "staff" ? "selected" : ""}>Staff</option>
          <option value="manager" ${member.role === "manager" ? "selected" : ""}>Manager</option>
        </select>

        <button type="button" class="btn btn-sm btn-outline-primary"
          data-staff-action="change-role" data-id="${escapeHTML(member.id)}">
          Save role
        </button>

        <button type="button" class="btn btn-sm btn-outline-secondary"
          data-staff-action="password-link"
          data-email="${escapeHTML(member.email)}">
          Generate password link
        </button>

        <button type="button" class="btn btn-sm btn-outline-danger"
          data-staff-action="remove" data-id="${escapeHTML(member.id)}">
          Remove access
        </button>
      </div>
    </div>
  `).join("");
}

// Display a generated link and provide a copy button.
function showStaffLink(message, link) {
  const box = $("#staff-message");
  if (!box) return;

  box.replaceChildren();

  const paragraph = document.createElement("p");
  paragraph.className = "text-success";
  paragraph.textContent = message;
  box.appendChild(paragraph);

  const input = document.createElement("input");
  input.type = "text";
  input.readOnly = true;
  input.className = "form-control mb-2";
  input.value = link;
  box.appendChild(input);

  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "btn btn-warning btn-sm";
  copyButton.textContent = "Copy link";

  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link);
      copyButton.textContent = "Copied!";
    } catch {
      input.select();
      document.execCommand("copy");
      copyButton.textContent = "Copied!";
    }
  });

  box.appendChild(copyButton);
}


// Invite a new team member.
$("#invite-staff-form")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!isOwner()) {
    return notify("Only the owner can invite team members.", "error");
  }

  const form = event.currentTarget;
  const name = $("#staff-name").value.trim();
  const email = $("#staff-email").value.trim();
  const role = $("#staff-role").value;
  const button = form.querySelector('[type="submit"]');

  if (!name || !email || !["staff", "manager"].includes(role)) {
    return notify("Please complete all invitation fields.", "error");
  }

  button.disabled = true;
  button.textContent = "Generating link...";

  try {
    const { data, error } = await db.functions.invoke("manage-staff2", {
      body: {
        action: "invite",
        name,
        email,
        role
      }
    });

    if (error) throw error;

    if (!data?.success || !data.invitationLink) {
      throw new Error(data?.error || "The invitation link could not be generated.");
    }

    showStaffLink(
      "Invitation created! Copy this link and send it to the team member.",
      data.invitationLink
    );

    form.reset();
    await loadStaff();

  } catch (error) {
    console.error("Invite error:", error);
    notify(error.message || "Could not create invitation.", "error");
  } finally {
    button.disabled = false;
    button.textContent = "Invite member";
  }
});

// Handle team-member buttons.
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-staff-action]");
  if (!button || !isOwner()) return;

  const action = button.dataset.staffAction;
  const id = button.dataset.id;

  button.disabled = true;

  try {
    // Change a member's role.
    if (action === "change-role") {
      const select = document.querySelector(`[data-staff-role="${CSS.escape(id)}"]`);
      if (!select) throw new Error("Role selector not found.");

      const { data, error } = await db.functions.invoke("manage-staff2", {
        body: {
          action: "update-role",
          target_user_id: id,
          role: select.value
        }
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Could not change role.");

      notify(data.message || "Role updated.");
      await loadStaff();
    }

    // Generate a password recovery link.
    if (action === "password-link") {
      const email = button.dataset.email;

      const { data, error } = await db.functions.invoke("manage-staff2", {
        body: {
          action: "password-link",
          email
        }
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Could not generate link.");

      showStaffLink(
        "Password link created. Copy and send it to the team member.",
        data.recoveryLink
      );
    }

    // Remove a team member.
    if (action === "remove") {
      if (!confirm("Remove this team member's access? They will no longer be able to sign in to the staff account.")) {
        return;
      }

      const { data, error } = await db.functions.invoke("manage-staff2", {
        body: {
          action: "remove",
          target_user_id: id
        }
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Could not remove account.");

      notify(data.message || "Team member removed.");
      await loadStaff();
    }

  } catch (error) {
    console.error("Staff action error:", error);
    notify(error.message || "The action could not be completed.", "error");
  } finally {
    button.disabled = false;
  }
});
