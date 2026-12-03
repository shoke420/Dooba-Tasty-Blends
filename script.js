
/* ==========================================
   DOOBA TASTY BLENDS
   PART 1 OF 6
   SUPABASE CONNECTION AND BASIC HELPERS
========================================== */

// 1. SUPABASE CONNECTION

const SUPABASE_URL =
  "https://ydzsvrdjjttwlvhhebvp.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_PQFqH-EFOmJ80MbXUVVpA_pUnxs-uO";

const STAFF_FUNCTION_URL =
  "https://ydzsvrdjjttwlvhhebvp.supabase.co/functions/v1/manage-staff2";

const WHATSAPP_NUMBER = "2348126380418";

const IMAGE_BUCKET = "product-images";

// Connect our website to Supabase.
if (!window.supabase) {
  alert("Supabase library was not loaded. Check index.html.");
  throw new Error("Supabase library missing.");
}

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      // Login session is kept in this browser tab session.
      // No localStorage is used.
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);


// 2. WEBSITE DATA

const state = {

  // Products loaded from Supabase
  products: [],

  // Categories loaded from Supabase
  categories: [],

  // Temporary shopping cart
  cart: [],

  // Shop settings
  settings: {
    kitchen_open: true,
    delivery_enabled: true,
    pickup_enabled: true,
    delivery_fee: 1000
  },

  // Menu search and category selection
  activeCategory: "All",
  search: "",

  // Logged-in kitchen user
  user: null,
  profile: null,

  // Customer orders
  orders: []

};


// 3. SHORTCUT FOR SELECTING HTML ELEMENTS

function getElement(selector) {
  return document.querySelector(selector);
}


// 4. SAFELY DISPLAY TEXT

function escapeHTML(value = "") {

  return String(value).replace(/[&<>"']/g, character => {

    const characters = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return characters[character];

  });

}


// 5. DISPLAY NAIRA CURRENCY

function formatMoney(amount) {

  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

}


// 6. GENERATE UNIQUE IDs

function createId(prefix) {

  return `${prefix}-${crypto.randomUUID()}`;

}


// 7. DISPLAY WEBSITE NOTIFICATIONS

function showNotification(message, type = "success") {

  const container = getElement("#notification-container");

  if (!container) {
    console.log(message);
    return;
  }

  const notification = document.createElement("div");

  notification.className = `dooba-notification ${type}`;

  notification.textContent = message;

  notification.style.cssText = `
    padding: 12px 16px;
    margin: 8px 0;
    border-radius: 10px;
    background: #fff4cc;
    color: #292929;
    border: 1px solid #f4b923;
  `;

  container.appendChild(notification);

  setTimeout(() => {
    notification.remove();
  }, 4500);

}


// 8. SHOW OR HIDE HTML ELEMENTS

function toggleVisibility(element, visible) {

  if (element) {
    element.hidden = !visible;
  }

}


// 9. SAVE ONE SHOP SETTING TO SUPABASE

async function saveSetting(key, value) {

  const { error } = await db
    .from("shop_settings")
    .upsert(
      {
        key: key,
        value: value,
        updated_at: new Date().toISOString()
      },
      {
        onConflict: "key"
      }
    );

  if (error) {
    throw error;
  }

  state.settings[key] = value;

}


// 10. LOAD SHOP SETTINGS FROM SUPABASE

async function loadSettings() {

  const { data, error } = await db
    .from("shop_settings")
    .select("key, value");

  if (error) {
    throw error;
  }

  // Start with the default settings.
  const defaults = {
    kitchen_open: true,
    delivery_enabled: true,
    pickup_enabled: true,
    delivery_fee: 1000
  };

  state.settings = { ...defaults };

  // Replace defaults with saved settings.
  (data || []).forEach(setting => {

    state.settings[setting.key] = setting.value;

  });

  console.log("Dooba shop settings loaded.");

}

/* ==========================================
   DOOBA TASTY BLENDS
   PART 2 OF 6
   PRODUCTS, CATEGORIES AND MENU
========================================== */


// 1. LOAD PRODUCTS FROM SUPABASE

async function loadProducts() {

  const { data, error } = await db
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Products loading error:", error);
    showNotification("Could not load products.", "error");
    throw error;
  }

  state.products = data || [];

  // Display products on the website.
  displayProducts();

  // Display products in Owner Kitchen.
  displayOwnerProducts();

  const availableProducts = state.products.filter(
    product => product.available
  );

  const count = getElement("#active-menu-items");

  if (count) {
    count.textContent = availableProducts.length;
  }

}


// 2. LOAD CATEGORIES FROM SUPABASE

async function loadCategories() {

  const { data, error } = await db
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    console.error("Categories loading error:", error);
    showNotification("Could not load categories.", "error");
    throw error;
  }

  state.categories = data || [];

  displayCategoryFilters();

  displayProductCategoryOptions();

  displayOwnerCategories();

  displayProducts();

}


// 3. DISPLAY CATEGORY FILTER BUTTONS

function displayCategoryFilters() {

  const container = getElement("#category-filters");

  if (!container) return;

  const categories = [
    "All",
    ...state.categories.map(category => category.name)
  ];

  container.innerHTML = categories.map(category => {

    const active =
      state.activeCategory === category ? "active" : "";

    return `
      <button
        type="button"
        class="category-filter ${active}"
        data-category="${escapeHTML(category)}">

        ${escapeHTML(category)}

      </button>
    `;

  }).join("");


  // Make category buttons work.

  container.querySelectorAll("[data-category]").forEach(button => {

    button.addEventListener("click", () => {

      state.activeCategory = button.dataset.category;

      displayCategoryFilters();

      displayProducts();

    });

  });

}


// 4. DISPLAY PRODUCTS ON THE CUSTOMER WEBSITE

function displayProducts() {

  const container = getElement("#product-list");

  if (!container) return;

  const searchTerm = state.search.toLowerCase();

  // Filter products according to category and search.
  const filteredProducts = state.products.filter(product => {

    const matchesCategory =
      state.activeCategory === "All" ||
      product.category === state.activeCategory;

    const searchableText = `
      ${product.name}
      ${product.category || ""}
      ${product.description || ""}
    `.toLowerCase();

    const matchesSearch = searchableText.includes(searchTerm);

    return (
      product.available === true &&
      matchesCategory &&
      matchesSearch
    );

  });


  // Display message if no products are available.

  if (filteredProducts.length === 0) {

    container.innerHTML = `
      <p class="empty-message">
        No products found. Please check again soon.
      </p>
    `;

    return;

  }


  // Build the product cards.

  container.innerHTML = filteredProducts.map(product => {

    const image = product.image_url
      ? `
        <img
          class="product-card-image"
          src="${escapeHTML(product.image_url)}"
          alt="${escapeHTML(product.name)}"
          loading="lazy">
      `
      : "";


    return `
      <article class="product-card">

        ${image}

        <div class="product-card-content">

          <p class="product-category">
            ${escapeHTML(product.category || "")}
          </p>

          <h3>
            ${escapeHTML(product.name)}
          </h3>

          <p>
            ${escapeHTML(product.description || "")}
          </p>

          <strong>
            ${formatMoney(product.price)}
          </strong>

          <button
            type="button"
            class="add-to-cart-btn"
            data-add-to-cart="${escapeHTML(product.id)}">

            Add to cart

          </button>

        </div>

      </article>
    `;

  }).join("");


  // Connect Add to Cart buttons.
  // Part 3 will provide the addToCart function.

  container.querySelectorAll("[data-add-to-cart]").forEach(button => {

    button.addEventListener("click", () => {

      addToCart(button.dataset.addToCart);

    });

  });

}


// 5. DISPLAY CATEGORIES IN THE OWNER PRODUCT FORM

function displayProductCategoryOptions() {

  const select = getElement("#product-category");

  if (!select) return;

  const previousValue = select.value;

  select.innerHTML = `
    <option value="">Choose a category</option>

    ${state.categories.map(category => `
      <option value="${escapeHTML(category.name)}">
        ${escapeHTML(category.name)}
      </option>
    `).join("")}
  `;

  if (
    state.categories.some(category =>
      category.name === previousValue
    )
  ) {

    select.value = previousValue;

  }

}


// 6. MENU SEARCH

const menuSearch = getElement("#menu-search");

if (menuSearch) {

  menuSearch.addEventListener("input", () => {

    state.search = menuSearch.value.trim();

    displayProducts();

  });

}


// 7. CLEAR MENU SEARCH

const clearSearchButton = getElement("#clear-menu-search");

if (clearSearchButton) {

  clearSearchButton.addEventListener("click", () => {

    if (menuSearch) {
      menuSearch.value = "";
    }

    state.search = "";

    displayProducts();

  });

}

/* ==========================================
   DOOBA TASTY BLENDS
   PART 3 OF 6
   CART AND CHECKOUT
========================================== */


// 1. ADD PRODUCT TO CART

function addToCart(productId) {

  const product = state.products.find(
    item => item.id === productId
  );

  if (!product || !product.available) {
    showNotification("This product is unavailable.", "error");
    return;
  }

  const existingItem = state.cart.find(
    item => item.productId === productId
  );

  if (existingItem) {
    existingItem.quantity += 1;
  } else {
    state.cart.push({
      productId: productId,
      name: product.name,
      price: Number(product.price),
      quantity: 1
    });
  }

  displayCart();

  showNotification("Added to cart!", "success");

}


// 2. CHANGE PRODUCT QUANTITY

function changeCartQuantity(productId, change) {

  const item = state.cart.find(
    product => product.productId === productId
  );

  if (!item) return;

  item.quantity += change;

  if (item.quantity <= 0) {
    state.cart = state.cart.filter(
      product => product.productId !== productId
    );
  }

  displayCart();

}


// 3. REMOVE PRODUCT FROM CART

function removeFromCart(productId) {

  state.cart = state.cart.filter(
    item => item.productId !== productId
  );

  displayCart();

}


// 4. CALCULATE CART TOTALS

function calculateCartTotals() {

  const subtotal = state.cart.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const deliveryFee =
    getElement("#order-type")?.value === "delivery" &&
    state.settings.deliveryEnabled
      ? Number(state.settings.deliveryFee || 0)
      : 0;

  return {
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee
  };

}


// 5. DISPLAY CART

function displayCart() {

  const container = getElement("#cart-items");

  const count = state.cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const smallCount = getElement("#cart-count");
  const largeCount = getElement("#cart-count-large");

  if (smallCount) smallCount.textContent = count;
  if (largeCount) largeCount.textContent = count;

  if (container) {

    if (state.cart.length === 0) {

      container.innerHTML = `
        <p>Your cart is empty.</p>
      `;

    } else {

      container.innerHTML = state.cart.map(item => `

        <div class="cart-item">

          <div>
            <strong>${escapeHTML(item.name)}</strong>
            <p>${formatMoney(item.price)} each</p>
          </div>

          <div class="cart-item-controls">

            <button
              type="button"
              data-cart-minus="${escapeHTML(item.productId)}">
              -
            </button>

            <span>${item.quantity}</span>

            <button
              type="button"
              data-cart-plus="${escapeHTML(item.productId)}">
              +
            </button>

            <button
              type="button"
              data-cart-remove="${escapeHTML(item.productId)}">
              Remove
            </button>

          </div>

          <strong>
            ${formatMoney(item.price * item.quantity)}
          </strong>

        </div>

      `).join("");

    }

    container.querySelectorAll("[data-cart-minus]").forEach(button => {
      button.addEventListener("click", () => {
        changeCartQuantity(button.dataset.cartMinus, -1);
      });
    });

    container.querySelectorAll("[data-cart-plus]").forEach(button => {
      button.addEventListener("click", () => {
        changeCartQuantity(button.dataset.cartPlus, 1);
      });
    });

    container.querySelectorAll("[data-cart-remove]").forEach(button => {
      button.addEventListener("click", () => {
        removeFromCart(button.dataset.cartRemove);
      });
    });

  }

  const totals = calculateCartTotals();

  const subtotalElement = getElement("#subtotal");
  const deliveryElement = getElement("#delivery-fee");
  const totalElement = getElement("#order-total");

  if (subtotalElement) {
    subtotalElement.textContent = formatMoney(totals.subtotal);
  }

  if (deliveryElement) {
    deliveryElement.textContent = formatMoney(totals.deliveryFee);
  }

  if (totalElement) {
    totalElement.textContent = formatMoney(totals.total);
  }

}


// 6. UPDATE CART WHEN ORDER TYPE CHANGES

const orderTypeSelect = getElement("#order-type");

if (orderTypeSelect) {

  orderTypeSelect.addEventListener("change", () => {

    const isDelivery = orderTypeSelect.value === "delivery";

    toggleVisibility(
      "#delivery-address-container",
      isDelivery
    );

    toggleVisibility(
      "#delivery-landmark-container",
      isDelivery
    );

    const address = getElement("#delivery-address");

    if (address) {
      address.required = isDelivery;
    }

    displayCart();

  });

}


// 7. SUBMIT CUSTOMER ORDER

const checkoutForm = getElement("#checkout-form");

if (checkoutForm) {

  checkoutForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (state.cart.length === 0) {
      showNotification("Your cart is empty.", "error");
      return;
    }

    if (!state.settings.kitchenOpen) {
      showNotification("Sorry, the kitchen is currently closed.", "error");
      return;
    }

    const customerName = getElement("#customer-name")?.value.trim();
    const customerPhone = getElement("#customer-phone")?.value.trim();
    const fulfillment = getElement("#order-type")?.value;
    const address = getElement("#delivery-address")?.value.trim() || "";
    const landmark = getElement("#delivery-landmark")?.value.trim() || "";
    const note = getElement("#order-note")?.value.trim() || "";

    if (!customerName || !customerPhone || !fulfillment) {
      showNotification("Please complete your details.", "error");
      return;
    }

    if (fulfillment === "delivery") {

      if (!state.settings.deliveryEnabled) {
        showNotification("Delivery is currently unavailable.", "error");
        return;
      }

      if (!address) {
        showNotification("Please enter your delivery address.", "error");
        return;
      }

    }

    if (fulfillment === "pickup" && !state.settings.pickupEnabled) {
      showNotification("Pickup is currently unavailable.", "error");
      return;
    }

    const totals = calculateCartTotals();

    const orderItems = state.cart.map(item => ({
      productId: item.productId,
      name: item.name,
      price: item.price,
      quantity: item.quantity
    }));

    const orderId = createId();

    // Open a blank tab immediately.
    // This helps prevent the browser from blocking WhatsApp later.

    const whatsappTab = window.open("about:blank", "_blank");

    const orderData = {
      id: orderId,
      customer_name: customerName,
      phone: customerPhone,
      address: fulfillment === "delivery"
        ? `${address}${landmark ? " - " + landmark : ""}`
        : "",
      fulfillment: fulfillment,
      items: orderItems,
      subtotal: totals.subtotal,
      delivery_fee: totals.deliveryFee,
      total: totals.total,
      status: "pending",
      note: note
    };

    const submitButton = checkoutForm.querySelector(
      '[type="submit"]'
    );

    if (submitButton) {
      submitButton.disabled = true;
    }

    try {

      // Save the order in Supabase first.

      const { error } = await db
        .from("orders")
        .insert([orderData]);

      if (error) throw error;

      // Build WhatsApp message.

      const itemLines = orderItems.map(item =>
        `${item.name} x ${item.quantity} = ${formatMoney(item.price * item.quantity)}`
      ).join("\n");

      const message = `
Hello Dooba Tasty Blends!

I would like to place an order.

Order reference: ${orderId}

Customer: ${customerName}
Phone: ${customerPhone}

Order type: ${fulfillment}

${fulfillment === "delivery" ? "Address: " + address + "\nLandmark: " + landmark : ""}

ORDER DETAILS:
${itemLines}

Subtotal: ${formatMoney(totals.subtotal)}
Delivery: ${formatMoney(totals.deliveryFee)}
TOTAL: ${formatMoney(totals.total)}

Note: ${note || "None"}

Thank you!
      `.trim();

      const whatsappURL =
        `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

      // Send the customer to WhatsApp.

      if (whatsappTab && !whatsappTab.closed) {
        whatsappTab.location.href = whatsappURL;
      } else {
        window.location.href = whatsappURL;
      }

      // Empty the cart after the database confirms the order.

      state.cart = [];
      displayCart();
      checkoutForm.reset();

      showNotification("Your order has been recorded!", "success");

    } catch (error) {

      console.error("Order submission error:", error);

      if (whatsappTab && !whatsappTab.closed) {
        whatsappTab.close();
      }

      showNotification(
        "Your order could not be saved. Please try again.",
        "error"
      );

    } finally {

      if (submitButton) {
        submitButton.disabled = false;
      }

    }

  });

}


// 8. DISPLAY CART WHEN THE PAGE LOADS

displayCart();

/* ==========================================
   DOOBA TASTY BLENDS
   PART 4 OF 6
   OWNER AND STAFF AUTHENTICATION
========================================== */


// 1. CHECK USER PROFILE

async function loadUserProfile(user) {

  if (!user) {
    state.user = null;
    state.profile = null;
    return null;
  }

  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Profile loading error:", error);
    showNotification("Could not load your account profile.", "error");
    return null;
  }

  state.user = user;
  state.profile = data || null;

  return state.profile;

}


// 2. CHECK ACCOUNT PERMISSIONS

function isOwner() {

  return state.profile?.role === "owner";

}


function isManager() {

  return state.profile?.role === "manager";

}


function isStaff() {

  return state.profile?.role === "staff";

}


function canManageKitchen() {

  return isOwner() || isManager();

}


function canViewOrders() {

  return isOwner() || isManager() || isStaff();

}


// 3. SHOW OWNER KITCHEN

function showOwnerKitchen() {

  toggleVisibility("#owner-login-section", !state.user);

  toggleVisibility("#owner-dashboard", Boolean(state.user));

  toggleVisibility("#owner-kitchen", true);

  const status = getElement("#kitchen-status-text");

  if (status) {
    status.textContent = state.user
      ? `Signed in as ${state.profile?.role || "user"}`
      : "Please sign in";
  }

  // Staff cannot manage products or settings.

  const managementSections = [
    "#add-product-form",
    "#add-category-form",
    "#save-shop-settings"
  ];

  managementSections.forEach(selector => {

    const element = getElement(selector);

    if (element) {
      element.hidden = !canManageKitchen();
    }

  });

}


// 4. OWNER LOGIN FORM

const ownerLoginForm = getElement("#owner-login-form");

if (ownerLoginForm) {

  ownerLoginForm.addEventListener("submit", async event => {

    event.preventDefault();

    const email = getElement("#owner-email")?.value.trim();
    const password = getElement("#owner-password")?.value;

    if (!email || !password) {
      showNotification("Enter your email and password.", "error");
      return;
    }

    const submitButton = ownerLoginForm.querySelector(
      '[type="submit"]'
    );

    if (submitButton) {
      submitButton.disabled = true;
    }

    try {

      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      const profile = await loadUserProfile(data.user);

      if (!profile) {
        await db.auth.signOut();
        throw new Error("Your account profile could not be found.");
      }

      showOwnerKitchen();

      showNotification("Login successful!", "success");

      await refreshOwnerDashboard();

    } catch (error) {

      console.error("Login error:", error);

      showNotification(
        error.message || "Login failed. Please try again.",
        "error"
      );

    } finally {

      if (submitButton) {
        submitButton.disabled = false;
      }

    }

  });

}


// 5. SIGN OUT

const ownerSignOutButton = getElement("#owner-sign-out");

if (ownerSignOutButton) {

  ownerSignOutButton.addEventListener("click", async () => {

    const { error } = await db.auth.signOut();

    if (error) {
      showNotification("Could not sign out.", "error");
      return;
    }

    state.user = null;
    state.profile = null;

    showOwnerKitchen();

    showNotification("You have signed out.", "success");

  });

}


// 6. OPEN OWNER KITCHEN

const openOwnerButton = getElement("#open-owner-kitchen");

if (openOwnerButton) {

  openOwnerButton.addEventListener("click", async () => {

    toggleVisibility("#owner-kitchen", true);

    const { data } = await db.auth.getSession();

    if (data.session?.user) {

      const profile = await loadUserProfile(data.session.user);

      if (profile) {
        showOwnerKitchen();
        await refreshOwnerDashboard();
      }

    } else {

      showOwnerKitchen();

    }

    getElement("#owner-kitchen")?.scrollIntoView({
      behavior: "smooth"
    });

  });

}


// 7. RETURN TO CUSTOMER MENU

const backToMenuButton = getElement("#back-to-menu");

if (backToMenuButton) {

  backToMenuButton.addEventListener("click", () => {

    toggleVisibility("#owner-kitchen", false);

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  });

}


// 8. CALL THE STAFF MANAGEMENT EDGE FUNCTION

async function callStaffFunction(action, details = {}) {

  const { data, error } = await db.auth.getSession();

  if (error || !data.session) {
    throw new Error("Please sign in again.");
  }

  const response = await fetch(STAFF_FUNCTION_URL, {

    method: "POST",

    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${data.session.access_token}`
    },

    body: JSON.stringify({
      action,
      ...details
    })

  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.error || result.message || "Staff management failed."
    );
  }

  return result;

}


// 9. RESTORE EXISTING LOGIN SESSION

async function restoreDoobaSession() {

  const { data, error } = await db.auth.getSession();

  if (error) {
    console.error("Session error:", error);
    return;
  }

  if (data.session?.user) {

    const profile = await loadUserProfile(data.session.user);

    if (profile) {

      showOwnerKitchen();

      await refreshOwnerDashboard();

    } else {

      await db.auth.signOut();

    }

  } else {

    state.user = null;
    state.profile = null;

    showOwnerKitchen();

  }

}

/* ==========================================
   DOOBA TASTY BLENDS
   PART 5 OF 6
   OWNER KITCHEN MANAGEMENT
========================================== */


// 1. DISPLAY PRODUCTS IN OWNER KITCHEN

function displayOwnerProducts() {

  const container = getElement("#owner-product-list");

  if (!container) return;

  if (!canManageKitchen()) {
    container.innerHTML = "<p>You do not have permission to manage products.</p>";
    return;
  }

  if (state.products.length === 0) {
    container.innerHTML = "<p>No products added yet.</p>";
    return;
  }

  container.innerHTML = state.products.map(product => `

    <div class="owner-product-item">

      ${product.image_url ? `
        <img
          src="${escapeHTML(product.image_url)}"
          alt="${escapeHTML(product.name)}"
          class="owner-product-image">
      ` : ""}

      <div>
        <h4>${escapeHTML(product.name)}</h4>

        <p>${escapeHTML(product.category || "No category")}</p>

        <strong>${formatMoney(product.price)}</strong>

        <p>
          ${product.available ? "Available" : "Unavailable"}
        </p>
      </div>

      <div class="owner-product-actions">

        <button
          type="button"
          data-toggle-product="${escapeHTML(product.id)}">

          ${product.available ? "Make unavailable" : "Make available"}

        </button>

        <button
          type="button"
          data-delete-product="${escapeHTML(product.id)}">

          Delete

        </button>

      </div>

    </div>

  `).join("");


  container.querySelectorAll("[data-toggle-product]").forEach(button => {

    button.addEventListener("click", async () => {

      await toggleProductAvailability(button.dataset.toggleProduct);

    });

  });


  container.querySelectorAll("[data-delete-product]").forEach(button => {

    button.addEventListener("click", async () => {

      await deleteProduct(button.dataset.deleteProduct);

    });

  });

}


// 2. ADD A NEW PRODUCT

const addProductForm = getElement("#add-product-form");

if (addProductForm) {

  addProductForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!canManageKitchen()) {
      showNotification("You do not have permission.", "error");
      return;
    }

    const name = getElement("#product-name")?.value.trim();
    const price = Number(getElement("#product-price")?.value);
    const category = getElement("#product-category")?.value;
    const description = getElement("#product-description")?.value.trim() || "";
    const imageFile = getElement("#product-photo")?.files?.[0];
    const imageURL = getElement("#product-image-url")?.value.trim() || "";

    if (!name || !category || !Number.isFinite(price) || price < 0) {
      showNotification("Please enter valid product details.", "error");
      return;
    }

    const submitButton = addProductForm.querySelector('[type="submit"]');

    if (submitButton) submitButton.disabled = true;

    try {

      let finalImageURL = imageURL;

      // Upload the photo to Supabase Storage if selected.

      if (imageFile) {

        const allowedTypes = [
          "image/jpeg",
          "image/png",
          "image/webp"
        ];

        if (!allowedTypes.includes(imageFile.type)) {
          throw new Error("Use a JPG, PNG or WebP image.");
        }

        if (imageFile.size > 5 * 1024 * 1024) {
          throw new Error("Image must be smaller than 5 MB.");
        }

        const extension = imageFile.name.split(".").pop().toLowerCase();

        const filePath = `${createId()}.${extension}`;

        const { error: uploadError } = await db.storage
          .from(STORAGE_BUCKET)
          .upload(filePath, imageFile, {
            cacheControl: "3600",
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: publicURLData } = db.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(filePath);

        finalImageURL = publicURLData.publicUrl;

      }

      const newProduct = {
        id: createId(),
        name,
        price,
        category,
        description,
        image_url: finalImageURL,
        available: true
      };

      const { error } = await db
        .from("products")
        .insert([newProduct]);

      if (error) throw error;

      addProductForm.reset();

      await loadProducts();

      showNotification("Product added successfully!", "success");

    } catch (error) {

      console.error("Add product error:", error);

      showNotification(
        error.message || "Could not add product.",
        "error"
      );

    } finally {

      if (submitButton) submitButton.disabled = false;

    }

  });

}


// 3. CHANGE PRODUCT AVAILABILITY

async function toggleProductAvailability(productId) {

  if (!canManageKitchen()) {
    showNotification("You do not have permission.", "error");
    return;
  }

  const product = state.products.find(
    item => item.id === productId
  );

  if (!product) return;

  const { error } = await db
    .from("products")
    .update({
      available: !product.available
    })
    .eq("id", productId);

  if (error) {
    console.error(error);
    showNotification("Could not update product.", "error");
    return;
  }

  await loadProducts();

  showNotification("Product availability updated.", "success");

}


// 4. DELETE A PRODUCT

async function deleteProduct(productId) {

  if (!canManageKitchen()) {
    showNotification("You do not have permission.", "error");
    return;
  }

  const confirmed = window.confirm(
    "Are you sure you want to delete this product?"
  );

  if (!confirmed) return;

  const { error } = await db
    .from("products")
    .delete()
    .eq("id", productId);

  if (error) {
    console.error(error);
    showNotification("Could not delete product.", "error");
    return;
  }

  await loadProducts();

  showNotification("Product deleted.", "success");

}


// 5. DISPLAY CATEGORIES IN OWNER KITCHEN

function displayOwnerCategories() {

  const container = getElement("#owner-category-list");

  if (!container) return;

  if (!canManageKitchen()) {
    container.innerHTML = "<p>You do not have permission to manage categories.</p>";
    return;
  }

  if (state.categories.length === 0) {
    container.innerHTML = "<p>No categories added yet.</p>";
    return;
  }

  container.innerHTML = state.categories.map(category => `

    <div class="owner-category-item">

      <span>${escapeHTML(category.name)}</span>

      <button
        type="button"
        data-delete-category="${escapeHTML(category.id)}">

        Delete

      </button>

    </div>

  `).join("");


  container.querySelectorAll("[data-delete-category]").forEach(button => {

    button.addEventListener("click", async () => {

      await deleteCategory(button.dataset.deleteCategory);

    });

  });

}


// 6. ADD A CATEGORY

const addCategoryForm = getElement("#add-category-form");

if (addCategoryForm) {

  addCategoryForm.addEventListener("submit", async event => {

    event.preventDefault();

    if (!canManageKitchen()) {
      showNotification("You do not have permission.", "error");
      return;
    }

    const name = getElement("#new-category-name")?.value.trim();

    if (!name) {
      showNotification("Enter a category name.", "error");
      return;
    }

    const alreadyExists = state.categories.some(
      category => category.name.toLowerCase() === name.toLowerCase()
    );

    if (alreadyExists) {
      showNotification("This category already exists.", "error");
      return;
    }

    try {

      const { error } = await db
        .from("categories")
        .insert([{
          id: createId(),
          name,
          sort_order: state.categories.length
        }]);

      if (error) throw error;

      addCategoryForm.reset();

      await loadCategories();

      showNotification("Category added!", "success");

    } catch (error) {

      console.error(error);

      showNotification(
        error.message || "Could not add category.",
        "error"
      );

    }

  });

}


// 7. DELETE A CATEGORY

async function deleteCategory(categoryId) {

  if (!canManageKitchen()) {
    showNotification("You do not have permission.", "error");
    return;
  }

  const category = state.categories.find(
    item => item.id === categoryId
  );

  if (!category) return;

  const categoryInUse = state.products.some(
    product => product.category === category.name
  );

  if (categoryInUse) {
    showNotification(
      "Move or delete products in this category first.",
      "error"
    );
    return;
  }

  if (!window.confirm(`Delete ${category.name}?`)) return;

  const { error } = await db
    .from("categories")
    .delete()
    .eq("id", categoryId);

  if (error) {
    console.error(error);
    showNotification("Could not delete category.", "error");
    return;
  }

  await loadCategories();

  showNotification("Category deleted.", "success");

}


// 8. CONNECT SHOP SETTINGS

function displayShopSettings() {

  const kitchenToggle = getElement("#kitchen-open-toggle");
  const deliveryToggle = getElement("#delivery-enabled-toggle");
  const pickupToggle = getElement("#pickup-enabled-toggle");
  const deliveryFeeInput = getElement("#owner-delivery-fee");

  if (kitchenToggle) {
    kitchenToggle.checked = Boolean(state.settings.kitchenOpen);
  }

  if (deliveryToggle) {
    deliveryToggle.checked = Boolean(state.settings.deliveryEnabled);
  }

  if (pickupToggle) {
    pickupToggle.checked = Boolean(state.settings.pickupEnabled);
  }

  if (deliveryFeeInput) {
    deliveryFeeInput.value = Number(state.settings.deliveryFee || 0);
  }

}


// 9. SAVE SHOP SETTINGS

const saveShopSettingsButton = getElement("#save-shop-settings");

if (saveShopSettingsButton) {

  saveShopSettingsButton.addEventListener("click", async () => {

    if (!canManageKitchen()) {
      showNotification("You do not have permission.", "error");
      return;
    }

    const newSettings = {
      kitchenOpen: Boolean(getElement("#kitchen-open-toggle")?.checked),
      deliveryEnabled: Boolean(getElement("#delivery-enabled-toggle")?.checked),
      pickupEnabled: Boolean(getElement("#pickup-enabled-toggle")?.checked),
      deliveryFee: Math.max(
        0,
        Number(getElement("#owner-delivery-fee")?.value || 0)
      )
    };

    if (!Number.isFinite(newSettings.deliveryFee)) {
      showNotification("Enter a valid delivery fee.", "error");
      return;
    }

    try {

      const settingsToSave = Object.entries(newSettings).map(
        ([key, value]) => ({
          key,
          value
        })
      );

      const { error } = await db
        .from("shop_settings")
        .upsert(settingsToSave, {
          onConflict: "key"
        });

      if (error) throw error;

      state.settings = {
        ...state.settings,
        ...newSettings
      };

      displayCart();

      showNotification("Shop settings saved!", "success");

    } catch (error) {

      console.error(error);

      showNotification(
        error.message || "Could not save shop settings.",
        "error"
      );

    }

  });

}

/* ==========================================
   DOOBA TASTY BLENDS
   PART 6 OF 6
   ORDERS DASHBOARD AND WEBSITE STARTUP
========================================== */


// 1. LOAD CUSTOMER ORDERS

async function loadOrders() {

  if (!canViewOrders()) {
    state.orders = [];
    return;
  }

  const { data, error } = await db
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Orders loading error:", error);
    showNotification("Could not load orders.", "error");
    throw error;
  }

  state.orders = data || [];

  displayOrders();

  updateOrderStatistics();

}


// 2. DISPLAY ORDERS IN OWNER KITCHEN

function displayOrders() {

  const container = getElement("#owner-order-list");

  if (!container) return;

  if (!canViewOrders()) {
    container.innerHTML = "<p>Please sign in to view orders.</p>";
    return;
  }

  if (state.orders.length === 0) {
    container.innerHTML = "<p>No orders recorded yet.</p>";
    return;
  }

  container.innerHTML = state.orders.map(order => {

    const items = Array.isArray(order.items)
      ? order.items.map(item => `
          <li>
            ${escapeHTML(item.name)} × ${Number(item.quantity)}
          </li>
        `).join("")
      : "";

    const orderDate = order.created_at
      ? new Date(order.created_at).toLocaleString()
      : "Date unavailable";

    const statusOptions = [
      "pending",
      "confirmed",
      "preparing",
      "ready",
      "completed",
      "cancelled"
    ];

    const statusDisplay = canManageKitchen()
      ? `
        <select
          data-order-status="${escapeHTML(order.id)}">

          ${statusOptions.map(status => `
            <option
              value="${status}"
              ${order.status === status ? "selected" : ""}>

              ${status.charAt(0).toUpperCase() + status.slice(1)}

            </option>
          `).join("")}

        </select>
      `
      : `<strong>${escapeHTML(order.status || "pending")}</strong>`;

    return `

      <article class="owner-order-card">

        <div class="owner-order-heading">

          <h3>Order ${escapeHTML(order.id)}</h3>

          <span>${escapeHTML(orderDate)}</span>

        </div>

        <p>
          <strong>Customer:</strong>
          ${escapeHTML(order.customer_name || "")}
        </p>

        <p>
          <strong>Phone:</strong>
          ${escapeHTML(order.phone || "")}
        </p>

        <p>
          <strong>Order type:</strong>
          ${escapeHTML(order.fulfillment || "")}
        </p>

        ${order.address ? `
          <p>
            <strong>Address:</strong>
            ${escapeHTML(order.address)}
          </p>
        ` : ""}

        <strong>Items:</strong>

        <ul>${items}</ul>

        <p>
          <strong>Subtotal:</strong>
          ${formatMoney(order.subtotal)}
        </p>

        <p>
          <strong>Delivery:</strong>
          ${formatMoney(order.delivery_fee)}
        </p>

        <p>
          <strong>Total:</strong>
          ${formatMoney(order.total)}
        </p>

        ${order.note ? `
          <p>
            <strong>Customer note:</strong>
            ${escapeHTML(order.note)}
          </p>
        ` : ""}

        <p>
          <strong>Status:</strong>
          ${statusDisplay}
        </p>

      </article>

    `;

  }).join("");


  // Connect status dropdowns.

  container.querySelectorAll("[data-order-status]").forEach(select => {

    select.addEventListener("change", async () => {

      await updateOrderStatus(
        select.dataset.orderStatus,
        select.value
      );

    });

  });

}


// 3. UPDATE ORDER STATUS

async function updateOrderStatus(orderId, newStatus) {

  if (!canManageKitchen()) {
    showNotification("You cannot update orders.", "error");
    return;
  }

  const allowedStatuses = [
    "pending",
    "confirmed",
    "preparing",
    "ready",
    "completed",
    "cancelled"
  ];

  if (!allowedStatuses.includes(newStatus)) {
    showNotification("Invalid order status.", "error");
    return;
  }

  const { error } = await db
    .from("orders")
    .update({
      status: newStatus
    })
    .eq("id", orderId);

  if (error) {
    console.error("Order update error:", error);
    showNotification("Could not update order status.", "error");
    return;
  }

  const order = state.orders.find(item => item.id === orderId);

  if (order) {
    order.status = newStatus;
  }

  displayOrders();

  showNotification("Order status updated.", "success");

}


// 4. UPDATE DASHBOARD STATISTICS

function updateOrderStatistics() {

  const recordedOrders = getElement("#recorded-orders");
  const estimatedSales = getElement("#estimated-sales");

  if (recordedOrders) {
    recordedOrders.textContent = state.orders.length;
  }

  const sales = state.orders
    .filter(order => order.status !== "cancelled")
    .reduce((total, order) => {
      return total + Number(order.total || 0);
    }, 0);

  if (estimatedSales) {
    estimatedSales.textContent = formatMoney(sales);
  }

}


// 5. EXPORT ORDERS TO CSV

const exportOrdersButton = getElement("#export-orders");

if (exportOrdersButton) {

  exportOrdersButton.addEventListener("click", () => {

    if (!canViewOrders()) {
      showNotification("Please sign in first.", "error");
      return;
    }

    if (state.orders.length === 0) {
      showNotification("There are no orders to export.", "error");
      return;
    }

    const headers = [
      "Order ID",
      "Customer",
      "Phone",
      "Address",
      "Fulfillment",
      "Items",
      "Subtotal",
      "Delivery Fee",
      "Total",
      "Status",
      "Date",
      "Note"
    ];

    const rows = state.orders.map(order => {

      const items = Array.isArray(order.items)
        ? order.items.map(item =>
            `${item.name} x ${item.quantity}`
          ).join("; ")
        : "";

      return [
        order.id,
        order.customer_name,
        order.phone,
        order.address,
        order.fulfillment,
        items,
        order.subtotal,
        order.delivery_fee,
        order.total,
        order.status,
        order.created_at,
        order.note
      ];

    });

    // Protect CSV cells from breaking the file.

    const csvCell = value => {
      const safeValue = String(value ?? "").replace(/"/g, '""');
      return `"${safeValue}"`;
    };

    const csvContent = [
      headers,
      ...rows
    ].map(row => row.map(csvCell).join(",")).join("\n");

    const blob = new Blob(
      ["\uFEFF" + csvContent],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "dooba-orders.csv";

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);

    showNotification("Orders exported successfully!", "success");

  });

}


// 6. PROTECT THE EXISTING ORDER RECORDS

const clearOrderLogButton = getElement("#clear-order-log");

if (clearOrderLogButton) {

  clearOrderLogButton.addEventListener("click", () => {

    showNotification(
      "Order deletion is disabled to protect your business records.",
      "info"
    );

  });

}


// 7. REFRESH THE OWNER DASHBOARD

async function refreshOwnerDashboard() {

  if (!state.user || !state.profile) return;

  try {

    await loadSettings();

    displayShopSettings();

    await loadProducts();

    await loadCategories();

    if (canViewOrders()) {
      await loadOrders();
    }

    showOwnerKitchen();

  } catch (error) {

    console.error("Dashboard refresh error:", error);

    showNotification(
      "Some dashboard information could not be loaded.",
      "error"
    );

  }

}


// 8. DISPLAY SHOP STATUS ON THE CUSTOMER WEBSITE

function displayShopStatus() {

  const kitchenStatus = getElement("#kitchen-status-text");
  const deliveryStatus = getElement("#delivery-status-text");
  const pickupStatus = getElement("#pickup-status-text");
  const deliveryFeeDisplay = getElement("#delivery-fee-display");

  if (kitchenStatus) {
    kitchenStatus.textContent = state.settings.kitchenOpen
      ? "Kitchen is open"
      : "Kitchen is closed";
  }

  if (deliveryStatus) {
    deliveryStatus.textContent = state.settings.deliveryEnabled
      ? "Delivery available"
      : "Delivery unavailable";
  }

  if (pickupStatus) {
    pickupStatus.textContent = state.settings.pickupEnabled
      ? "Pickup available"
      : "Pickup unavailable";
  }

  if (deliveryFeeDisplay) {
    deliveryFeeDisplay.textContent = formatMoney(
      state.settings.deliveryFee || 0
    );
  }

}


// 9. WEBSITE INITIALIZATION

async function initDooba() {

  console.log("Starting Dooba Tasty Blends...");

  try {

    // Load saved shop settings.

    await loadSettings();

    displayShopSettings();

    displayShopStatus();

    // Load customer menu.

    await loadCategories();

    await loadProducts();

    displayProducts();

    displayCart();

    // Restore any existing login session.

    await restoreDoobaSession();

    console.log("Dooba Tasty Blends is ready!");

  } catch (error) {

    console.error("Website startup error:", error);

    showNotification(
      "Some website information could not be loaded. Please refresh.",
      "error"
    );

  }

}


// 10. KEEP THE WEBSITE STATUS UPDATED AFTER SETTINGS CHANGE

const originalSaveSettingsButton = getElement("#save-shop-settings");

if (originalSaveSettingsButton) {

  originalSaveSettingsButton.addEventListener("click", () => {

    // Give the settings save operation time to finish.

    setTimeout(() => {
      displayShopStatus();
    }, 500);

  });

}


// 11. MAKE USEFUL FUNCTIONS AVAILABLE TO OTHER WEBSITE PAGES

window.DoobaApp = {

  db,

  callStaffFunction,

  refreshOwnerDashboard,

  loadProducts,

  loadCategories,

  loadOrders,

  getProfile: () => state.profile,

  getUser: () => state.user

};


// 12. START THE WEBSITE

if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    initDooba,
    { once: true }
  );

} else {

  initDooba();

}
