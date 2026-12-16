const PRODUCTS = window.PESNICOM_PRODUCTS || [];
const USE_CASES = window.PESNICOM_USE_CASES || [];
const money = n => "₦\u00a0" + Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const read = (key, fallback = []) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

/* Multi-account storage */
const SESSION_IDLE_MS = 15 * 60 * 1000;
const PIN_CHANGE_LOCK_MS = 5 * 60 * 60 * 1000;

function getAccountsDB() { return read("pesnicomAccounts", {}); }
function saveAccountsDB(db) { write("pesnicomAccounts", db); }
function normalizeEmail(email) { return String(email || "").trim().toLowerCase(); }
function getAccount(email) {
  const key = normalizeEmail(email);
  if (!key) return null;
  return getAccountsDB()[key] || null;
}
function saveAccount(email, data) {
  const key = normalizeEmail(email);
  if (!key) return;
  const db = getAccountsDB();
  db[key] = { ...(db[key] || {}), ...data, email: key };
  saveAccountsDB(db);
}
function createAccount(payload) {
  const key = normalizeEmail(payload.email);
  if (!key) throw new Error("Email required");
  const db = getAccountsDB();
  if (db[key]) throw new Error("Account already exists");
  const acctNum = "90" + String(Math.floor(10000000 + Math.random() * 90000000));
  const account = {
    email: key,
    password: String(payload.password || ""),
    name: payload.name || "",
    surname: payload.surname || "",
    firstName: payload.firstName || "",
    middleName: payload.middleName || "",
    phone: "", nin: "",
    phoneVerified: false, ninVerified: false,
    pin: "", pinChangeCount: 0, pinChangeLockUntil: 0,
    pinFailCount: 0, accountLocked: false,
    walletBalance: 50000, cart: [], ownedCards: [], activity: [], sessionLogs: [],
    virtualAccount: acctNum, profilePhoto: "",
    createdAt: new Date().toISOString()
  };
  db[key] = account; saveAccountsDB(db); return account;
}
function updateCurrentAccount(patch) {
  const session = getSession();
  if (!session?.email) return null;
  const acc = getAccount(session.email);
  if (!acc) return null;
  const next = { ...acc, ...patch };
  saveAccount(session.email, next);
  return next;
}
function currentAccount() {
  const session = getSession();
  if (!session?.email) return null;
  return getAccount(session.email);
}
function getCart() { return currentAccount()?.cart || []; }
function setCart(cart) { updateCurrentAccount({ cart: cart || [] }); }
function getCards() { return currentAccount()?.ownedCards || []; }
function setCards(cards) { updateCurrentAccount({ ownedCards: cards || [] }); }
function getActivity() { return currentAccount()?.activity || []; }
function saveActivity(list) { updateCurrentAccount({ activity: list || [] }); }
function getWalletBalance() {
  const acc = currentAccount();
  if (!acc) return 0;
  if (typeof acc.walletBalance !== "number") { updateCurrentAccount({ walletBalance: 50000 }); return 50000; }
  return Number.isFinite(acc.walletBalance) ? acc.walletBalance : 0;
}
function setWalletBalance(amount) {
  const safe = Math.max(0, Number(amount) || 0);
  updateCurrentAccount({ walletBalance: safe });
  updateBadges();
  return safe;
}
function getUserPin() { return currentAccount()?.pin || ""; }
function setUserPin(pin) { updateCurrentAccount({ pin: String(pin || "") }); }
function getUserBankAccount() {
  const acc = currentAccount();
  const session = getSession();
  const fullName = (acc?.name || session?.name || "User").toUpperCase();
  let acct = acc?.virtualAccount;
  if (!acct) {
    acct = "90" + String(Math.floor(10000000 + Math.random() * 90000000));
    updateCurrentAccount({ virtualAccount: acct });
  }
  return { bankName: "PesniCom Microfinance Bank", accountNumber: acct, accountName: `PESNICOM / ${fullName}` };
}
const walletBalance = () => getWalletBalance();
const cardsTotalBalance = () => getCards().reduce((sum, card) => sum + Number(card.balance || 0), 0);
const countCart = cart => cart.reduce((s, x) => s + x.qty, 0);
const itemKeyOf = item => String(item?.key ?? item?.id ?? "");

function getSession() {
  try {
    const raw = localStorage.getItem("pesnicomSession");
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session?.email) return null;
    const last = Number(session.lastActiveAt || Date.parse(session.signedInAt) || 0);
    const keep = !!session.keepLoggedIn;
    if (!keep && last && Date.now() - last > SESSION_IDLE_MS) { clearSession(); return null; }
    if (keep && last && Date.now() - last > SESSION_IDLE_MS) {
      session.needsPassword = true;
      localStorage.setItem("pesnicomSession", JSON.stringify(session));
    }
    return session;
  } catch { return null; }
}
function touchSession() {
  const session = getSession();
  if (!session) return;
  session.lastActiveAt = Date.now();
  localStorage.setItem("pesnicomSession", JSON.stringify(session));
}
function setSession(session) {
  const payload = {
    email: normalizeEmail(session.email),
    name: session.name || "",
    signedInAt: session.signedInAt || new Date().toISOString(),
    lastActiveAt: Date.now(),
    keepLoggedIn: !!session.keepLoggedIn,
    needsPassword: !!session.needsPassword
  };
  localStorage.setItem("pesnicomSession", JSON.stringify(payload));
  sessionStorage.removeItem("pesnicomLoggedOut");
}
function clearSession() {
  localStorage.removeItem("pesnicomSession");
  sessionStorage.setItem("pesnicomLoggedOut", "1");
}
function requireSessionOptional() { return getSession(); }
function isIdentityVerified() {
  const acc = currentAccount();
  return !!(acc && acc.phoneVerified && acc.ninVerified);
}
function isAccountLocked() { return !!(currentAccount()?.accountLocked); }
function getPinFailCount() { return Number(currentAccount()?.pinFailCount || 0); }
function recordPinFail() {
  const acc = currentAccount();
  if (!acc) return 0;
  const n = (acc.pinFailCount || 0) + 1;
  const patch = { pinFailCount: n };
  if (n >= 3) { patch.accountLocked = true; toast("Account locked after 3 failed PIN attempts. Contact customer service.", "error"); }
  updateCurrentAccount(patch);
  return n;
}
function clearPinFails() { updateCurrentAccount({ pinFailCount: 0 }); }

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Bank-grade Toast Notifications */
function toast(msg, type = "info") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.className = `toast toast--${type} show`;
  el.innerHTML = `<span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-close" aria-label="Dismiss">×</button>`;
  el.querySelector(".toast-close")?.addEventListener("click", () => el.classList.remove("show"));
  clearTimeout(window.pesnicomToastTimer);
  window.pesnicomToastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

function updateBadges() {
  const count = countCart(getCart());
  document.querySelectorAll("[data-cart-count]").forEach(el => el.textContent = count);
  document.querySelectorAll("[data-wallet-balance]").forEach(el => {
    if (el.dataset.hidden === "1") return;
    el.textContent = money(getWalletBalance());
  });
}

function playCartSound() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = new C(), now = ctx.currentTime;
    [880, 1174].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * .075);
      gain.gain.setValueAtTime(.0001, now + i * .075);
      gain.gain.exponentialRampToValueAtTime(.075, now + i * .075 + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, now + i * .075 + .12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * .075);
      osc.stop(now + i * .075 + .13);
    });
    setTimeout(() => ctx.close(), 350);
  } catch (e) {}
}

function buttonFeedback(button, doneText = "Added") {
  if (!button || button.dataset.busy === "1") return;
  button.dataset.busy = "1";
  const original = button.innerHTML;
  button.disabled = true;
  button.classList.add("is-loading");
  button.innerHTML = '<span class="mini-spinner"></span>';
  setTimeout(() => {
    button.classList.remove("is-loading");
    button.classList.add("is-done");
    button.innerHTML = "✓";
    setTimeout(() => {
      button.classList.remove("is-done");
      button.innerHTML = original;
      button.disabled = false;
      delete button.dataset.busy;
    }, 650);
  }, 430);
}

function networkBadgeHTML(network, light = false) {
  const net = String(network || "VISA");
  if (net === "Mastercard") {
    return `<span class="net-badge net-badge--mc ${light ? "net-badge--mc-light" : ""}"><i></i><b></b></span>`;
  }
  if (net === "Verve") {
    return `<span class="net-badge net-badge--verve ${light ? "net-badge--verve-light" : ""}">VERVE</span>`;
  }
  return `<span class="net-badge ${light ? "net-badge--visa-light" : "net-badge--visa"}">VISA</span>`;
}

function cartNetworkRowHTML(network) {
  const net = String(network || "VISA");
  const label = net === "Mastercard" ? "Mastercard" : net === "Verve" ? "Verve" : "Card";
  return `<span class="cart-network-row" title="${esc(net)}">${networkBadgeHTML(net)}<span class="cart-network-label">${label}</span></span>`;
}

function addToCart(id, button) {
  const p = PRODUCTS.find(x => String(x.id) === String(id));
  if (!p) return;
  if (button?.dataset.busy === "1") return;
  const cart = getCart();
  const key = itemKeyOf(p);
  const row = cart.find(x => itemKeyOf(x) === key);
  if (row) row.qty++;
  else cart.push({ ...p, key, network: p.network || "VISA", qty: 1 });
  setCart(cart);
  updateBadges();
  buttonFeedback(button);
  playCartSound();
  toast(`${p.name} added to your cart`, "info");
}

function changeQty(id, delta, button) {
  const targetKey = String(id);
  if (button?.dataset.busy === "1") return;
  buttonFeedback(button);
  setTimeout(() => {
    let cart = getCart();
    const row = cart.find(x => itemKeyOf(x) === targetKey);
    if (row) {
      row.qty += delta;
      if (row.qty <= 0) cart = cart.filter(x => itemKeyOf(x) !== targetKey);
    }
    setCart(cart);
    renderCart();
    updateBadges();
  }, 430);
}

function removeItem(id, button) {
  const targetKey = String(id);
  if (button?.dataset.busy === "1") return;
  if (button) {
    buttonFeedback(button, "Removed");
    setTimeout(() => {
      setCart(getCart().filter(x => itemKeyOf(x) !== targetKey));
      renderCart();
      updateBadges();
    }, 430);
  } else {
    setCart(getCart().filter(x => itemKeyOf(x) !== targetKey));
    renderCart();
    updateBadges();
  }
}

function calcFee(amount) {
  const a = Number(amount) || 0;
  if (a <= 0) return 0;
  return Math.max(50, Math.round(a * 0.02));
}

function smoothScrollToBuilderOnMobile() {
  if (!window.matchMedia("(max-width: 760px)").matches) return;
  const panel = document.querySelector(".builder-panel");
  if (!panel) return;
  const y = panel.getBoundingClientRect().top + window.scrollY - 82;
  window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
}

function renderStoreBuilder() {
  const gallery = document.getElementById("useCaseGallery");
  const purpose = document.getElementById("cardPurpose");
  const amountInput = document.getElementById("cardAmount");
  const addBtn = document.getElementById("builderAddBtn");
  const networkGroup = document.getElementById("cardNetworkGroup");
  if (!gallery || !purpose || !amountInput || !addBtn) return;

  let selectedNetwork = "VISA";

  networkGroup?.querySelectorAll(".network-option").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedNetwork = btn.dataset.network || "VISA";
      networkGroup.querySelectorAll(".network-option").forEach(other => {
        const active = other === btn;
        other.classList.toggle("selected", active);
        other.setAttribute("aria-pressed", String(active));
      });
    });
  });

  const cases = USE_CASES.length ? USE_CASES : PRODUCTS.map((p, i) => ({
    id: String(p.id),
    label: p.detail || p.name,
    short: p.name,
    image: p.image
  }));

  purpose.innerHTML = cases.map(c =>
    `<option value="${c.id}">${esc(c.label)}</option>`
  ).join("");

  gallery.innerHTML = cases.map((c, i) => `
    <button
      type="button"
      class="use-case-tile${i === 0 ? " active" : ""}"
      data-id="${c.id}"
      aria-label="${esc(c.short)}"
    >
      <img src="${c.image}" alt="${esc(c.short)}" loading="lazy">
      <span>${esc(c.short)}</span>
    </button>
  `).join("");

  function selectedCase() {
    const id = purpose.value;
    return cases.find(c => c.id === id) || cases[0];
  }

  function refreshTotals() {
    const amount = Number(amountInput.value) || 0;
    const fee = calcFee(amount);
    const feeEl = document.getElementById("builderFee");
    const totalEl = document.getElementById("builderTotal");
    if (feeEl) feeEl.textContent = money(fee);
    if (totalEl) totalEl.textContent = money(amount + fee);
  }

  function selectCase(id, shouldScrollMobile = false) {
    purpose.value = id;
    gallery.querySelectorAll(".use-case-tile").forEach(tile => {
      tile.classList.toggle("active", tile.dataset.id === id);
    });
    if (shouldScrollMobile) {
      smoothScrollToBuilderOnMobile();
    }
  }

  gallery.querySelectorAll(".use-case-tile").forEach(tile => {
    tile.addEventListener("click", () => selectCase(tile.dataset.id, true));
  });

  purpose.addEventListener("change", () => selectCase(purpose.value, false));
  amountInput.addEventListener("input", refreshTotals);
  refreshTotals();

  addBtn.addEventListener("click", () => {
    if (addBtn.dataset.busy === "1") return;
    const amount = Number(amountInput.value);
    if (!Number.isFinite(amount) || amount < 500) {
      toast("Enter an amount of at least ₦500", "warning");
      return;
    }
    const useCase = selectedCase();
    if (!useCase) return;

    const fee = calcFee(amount);
    const cart = getCart();
    const key = `${useCase.id}_${amount}_${selectedNetwork}`;
    const existing = cart.find(x => itemKeyOf(x) === key);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({
        key,
        id: key,
        name: useCase.short,
        purpose: useCase.label,
        purposeId: useCase.id,
        network: selectedNetwork,
        value: amount,
        fee,
        image: useCase.image,
        expiryDays: 30,
        qty: 1
      });
    }
    setCart(cart);
    updateBadges();
    buttonFeedback(addBtn);
    playCartSound();
    toast(`${useCase.short} (${selectedNetwork}) · ${money(amount)} added`, "info");
  });
}

function renderProducts() {
  renderStoreBuilder();
}

function renderCart() {
  const target = document.getElementById("cartList");
  if (!target) return;

  const cart = getCart();
  const subtotal = cart.reduce((s, x) => s + x.value * x.qty, 0);
  const fees = cart.reduce((s, x) => s + x.fee * x.qty, 0);
  const count = countCart(cart);

  if (!cart.length) {
    target.innerHTML = `
      <div class="empty-cart">
        <h3>Your cart is empty</h3>
        <p>Choose a card from the store and it will appear here.</p>
        <a class="primary-button" href="index.html">Explore the store</a>
      </div>
    `;
  } else {
    target.innerHTML = cart.map(x => {
      const k = esc(itemKeyOf(x));
      return `
      <article class="cart-line" data-key="${k}">
        <img src="${esc(x.image)}" alt="${esc(x.name)}">
        <div>
          <h3>${esc(x.name)}</h3>
          <p class="cart-item-price">${money(x.value)}</p>
          ${cartNetworkRowHTML(x.network)}
          <div class="quantity">
            <button
              type="button"
              aria-label="Decrease ${esc(x.name)} quantity"
              data-action="dec"
              data-key="${k}"
            ><img src="assets/icons/minus.svg" alt="" width="14" height="14"></button>
            <strong>${x.qty}</strong>
            <button
              type="button"
              aria-label="Increase ${esc(x.name)} quantity"
              data-action="inc"
              data-key="${k}"
            ><img src="assets/icons/plus.svg" alt="" width="14" height="14"></button>
          </div>
          <button
            type="button"
            class="remove-link"
            data-action="remove"
            data-key="${k}"
          >
            Remove
          </button>
        </div>
        <div class="line-total">${money(x.value * x.qty)}</div>
      </article>
    `;
    }).join("");

    target.querySelectorAll('[data-action="dec"]').forEach(btn => {
      btn.addEventListener("click", () => changeQty(btn.dataset.key, -1, btn));
    });
    target.querySelectorAll('[data-action="inc"]').forEach(btn => {
      btn.addEventListener("click", () => changeQty(btn.dataset.key, 1, btn));
    });
    target.querySelectorAll('[data-action="remove"]').forEach(btn => {
      btn.addEventListener("click", () => removeItem(btn.dataset.key, btn));
    });
  }

  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = money(val);
  };
  set("cartSubtotal", subtotal);
  set("cartFees", fees);
  set("cartTotal", subtotal + fees);

  const countEl = document.getElementById("cartItemCount");
  if (countEl) {
    countEl.textContent = `${count} item${count === 1 ? "" : "s"}`;
  }

  icons();
  updateBadges();
}

/* --------------------------------------------------------------------------
   Card Generation: Dual Credentials (Payment Gateways + PesniCom NG Portal)
   -------------------------------------------------------------------------- */
function generateGatewayPan(network) {
  const prefix = network === "Mastercard" ? "5399" : network === "Verve" ? "5061" : "4532";
  const rest = Array.from({ length: 12 }, () => Math.floor(Math.random() * 10)).join("");
  return prefix + rest;
}

function generatePortalCardId() {
  const block1 = Math.floor(1000 + Math.random() * 9000);
  const block2 = Math.floor(1000 + Math.random() * 9000);
  return `PCN-${block1}-${block2}`;
}

function makeCard(p) {
  const network = p.network || "VISA";
  const pan = generateGatewayPan(network);
  const cvv = String(Math.floor(100 + Math.random() * 900));
  const portalNumber = generatePortalCardId();
  const portalSecurityCode = String(Math.floor(100000 + Math.random() * 900000));
  const now = new Date();
  const exp = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    id: `tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    productId: p.id,
    name: p.name,
    purpose: p.purpose || p.name,
    network,
    value: p.value,
    originalBalance: p.value,
    balance: p.value,
    fee: p.fee,
    image: p.image,
    number: pan,
    cvv,
    portalNumber,
    portalSecurityCode,
    expiry: `${String(exp.getMonth() + 1).padStart(2, "0")}/${String(exp.getFullYear()).slice(-2)}`,
    createdAt: new Date().toISOString(),
    transactions: []
  };
}

/* --------------------------------------------------------------------------
   OPay-Style Secured 4-Digit PIN Pad & Bank-Grade Checkout Processing
   -------------------------------------------------------------------------- */
function ensureModal() {
  let modal = document.getElementById("pesnicomModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "pesnicomModal";
    modal.className = "pesnicom-modal";
    modal.innerHTML = '<div class="modal-backdrop" onclick="closePesniComModal()"></div><section class="modal-dialog" id="modalDialog" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><button class="modal-close" aria-label="Close details" onclick="closePesniComModal()">✕</button><div id="modalContent"></div></section>';
    document.body.appendChild(modal);
  }
  return modal;
}

function showModal(html, extraDialogClass = "") {
  const modal = ensureModal();
  const dialog = document.getElementById("modalDialog");
  dialog.className = `modal-dialog ${extraDialogClass}`.trim();
  document.getElementById("modalContent").innerHTML = html;
  modal.classList.add("open");
  document.body.classList.add("modal-open");
}

function closePesniComModal() {
  document.getElementById("pesnicomModal")?.classList.remove("open");
  document.body.classList.remove("modal-open");
}

function openPinPadCheckout(cart, grandTotal) {
  if (typeof isAccountLocked === "function" && isAccountLocked()) {
    toast("Account locked. Contact customer service to unlock.", "error");
    showModal(`
      <div class="tx-result-box tx-result-box--minimal">
        <h2 id="modalTitle">Account locked</h2>
        <p>Too many failed PIN attempts. Contact support to unlock.</p>
        <div class="tx-result-actions">
          <button type="button" class="primary-button" onclick="closePesniComModal()">Close</button>
        </div>
      </div>
    `, "sheet-dialog");
    return;
  }

  const savedPin = getUserPin();
  if (!savedPin) {
    toast("Set your 4-digit transaction PIN in Profile first", "warning");
    showModal(`
      <div class="tx-result-box tx-result-box--minimal">
        <h2 id="modalTitle">Transaction PIN not set</h2>
        <p>Create a 4-digit PIN in Profile before you can purchase cards.</p>
        <div class="tx-result-actions">
          <a class="primary-button" href="profile.html">Set PIN</a>
        </div>
      </div>
    `, "sheet-dialog");
    return;
  }

  let entered = "";
  const walletBal = getWalletBalance();

  showModal(`
    <div class="pinpad-header">
      <div class="pinpad-shield">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>
      </div>
      <h2 id="modalTitle">Enter Transaction PIN</h2>
      <p>Authorize your PesniCom card purchase</p>
    </div>

    <div class="pinpad-summary">
      <div><span>Amount to Debit</span><strong>${money(grandTotal)}</strong></div>
      <div><span>Wallet Balance</span><strong>${money(walletBal)}</strong></div>
    </div>

    <div class="pin-dots" id="pinDots">
      <div class="pin-dot"></div>
      <div class="pin-dot"></div>
      <div class="pin-dot"></div>
      <div class="pin-dot"></div>
    </div>
    <div class="pinpad-error" id="pinpadError"></div>

    <div class="pinpad-grid" id="pinpadGrid">
      <button type="button" class="pin-key" data-digit="1">1</button>
      <button type="button" class="pin-key" data-digit="2">2</button>
      <button type="button" class="pin-key" data-digit="3">3</button>
      <button type="button" class="pin-key" data-digit="4">4</button>
      <button type="button" class="pin-key" data-digit="5">5</button>
      <button type="button" class="pin-key" data-digit="6">6</button>
      <button type="button" class="pin-key" data-digit="7">7</button>
      <button type="button" class="pin-key" data-digit="8">8</button>
      <button type="button" class="pin-key" data-digit="9">9</button>
      <button type="button" class="pin-key pin-key--fn" data-action="clear">Clear</button>
      <button type="button" class="pin-key" data-digit="0">0</button>
      <button type="button" class="pin-key pin-key--fn" data-action="back">⌫</button>
    </div>
    <div class="pinpad-secure-note">Secured by PesniCom Vault Encryption</div>
  `, "pinpad-dialog");

  const dots = document.querySelectorAll("#pinDots .pin-dot");
  const errEl = document.getElementById("pinpadError");

  function syncDots(isError = false) {
    dots.forEach((d, idx) => {
      d.classList.toggle("filled", idx < entered.length);
      d.classList.toggle("error", isError);
    });
  }

  function submitPin() {
    if (entered !== savedPin) {
      syncDots(true);
      const fails = (typeof recordPinFail === "function") ? recordPinFail() : 0;
      if (typeof isAccountLocked === "function" && isAccountLocked()) {
        closePesniComModal();
        openPinPadCheckout(cart, grandTotal); // re-open will show lock screen
        return;
      }
      const left = Math.max(0, 3 - fails);
      if (errEl) errEl.textContent = left > 0
        ? `Incorrect PIN. ${left} attempt${left === 1 ? "" : "s"} left before lock.`
        : "Account locked. Contact customer service.";
      toast("Incorrect transaction PIN", "error");
      setTimeout(() => {
        entered = "";
        syncDots(false);
        if (left <= 0) {
          closePesniComModal();
          openPinPadCheckout(cart, grandTotal);
        }
      }, 450);
      return;
    }
    if (typeof clearPinFails === "function") clearPinFails();

    // Show processing state
    showModal(`
      <div class="tx-result-box" style="padding:26px 10px;">
        <div class="mini-spinner" style="width:34px;height:34px;border-width:3px;margin:0 auto 16px;"></div>
        <h2 id="modalTitle">Verifying Transaction...</h2>
        <p>Checking wallet balance and issuing your virtual card(s)</p>
      </div>
    `, "pinpad-dialog");

    setTimeout(() => {
      // Check simulated or actual browser offline network status
      if (navigator.onLine === false) {
        toast("Network error: Unable to reach PesniCom server", "warning");
        showModal(`
          <div class="tx-result-box">
            <div class="tx-status-icon tx-status-icon--network">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 1l22 22M16.72 11.06A10.94 10.94 0 0 1 19 12.55M5 12.55a10.94 10.94 0 0 1 5.17-2.39M10.71 5.05A16 16 0 0 1 22.58 9M1.42 9a15.91 15.91 0 0 1 4.7-2.88M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>
            </div>
            <span class="tx-result-badge tx-result-badge--network">NETWORK ISSUE</span>
            <h2 id="modalTitle">Connection Interrupted</h2>
            <p>We could not verify your transaction due to a network issue. Your wallet was not debited.</p>
            <div class="tx-result-actions">
              <button type="button" class="primary-button" style="justify-content:center;background:#0a1628!important;color:#fff!important;" onclick="closePesniComModal()">Try Again</button>
            </div>
          </div>
        `, "pinpad-dialog");
        return;
      }

      const currentWallet = getWalletBalance();
      if (currentWallet < grandTotal) {
        const shortfall = grandTotal - currentWallet;
        toast("Insufficient wallet balance for this purchase", "error");
        showModal(`
          <div class="tx-result-box">
            <div class="tx-status-icon tx-status-icon--failed">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>
            </div>
            <span class="tx-result-badge tx-result-badge--failed">INSUFFICIENT FUNDS</span>
            <h2 id="modalTitle">Transaction Declined</h2>
            <p>Your PesniCom wallet balance is insufficient to complete this card purchase.</p>
            <div class="tx-receipt-card">
              <div><span>Required Total</span><strong>${money(grandTotal)}</strong></div>
              <div><span>Wallet Balance</span><strong>${money(currentWallet)}</strong></div>
              <div><span>Shortfall</span><strong style="color:#b91c1c;">${money(shortfall)}</strong></div>
            </div>
            <div class="tx-result-actions">
              <a class="primary-button" href="profile.html" style="justify-content:center;background:#0a1628!important;color:#fff!important;">Fund Wallet via Bank Account</a>
              <button type="button" class="secondary-button" onclick="closePesniComModal()">Close</button>
            </div>
          </div>
        `, "pinpad-dialog");
        return;
      }

      // Debit independent wallet balance and issue cards
      const remainingWallet = setWalletBalance(currentWallet - grandTotal);
      const cards = getCards();
      const activity = getActivity();
      const issuedCount = countCart(cart);

      cart.forEach(item => {
        for (let i = 0; i < item.qty; i++) {
          const card = makeCard(item);
          cards.push(card);
          activity.unshift({
            id: `act_${Date.now()}_${Math.random()}`,
            type: "purchase",
            title: `${card.name} card purchased`,
            description: `${card.network} · Card ending ${card.number.slice(-4)}`,
            amount: card.value + card.fee,
            status: "success",
            createdAt: new Date().toISOString(),
            cardId: card.id
          });
        }
      });

      setCards(cards);
      saveActivity(activity);
      setCart([]);
      updateBadges();
      renderCart();

      toast("Transaction successful! Virtual card issued.", "success");
      showModal(`
        <div class="tx-result-box tx-result-box--minimal">
          <div class="tx-minimal-icon tx-minimal-icon--ok">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M20 6 9 17l-5-5"/></svg>
          </div>
          <h2 id="modalTitle">Purchase successful</h2>
          <p>${issuedCount} card${issuedCount === 1 ? "" : "s"} issued · ${money(grandTotal)}</p>
          <div class="tx-result-actions">
            <a class="primary-button" href="cards.html">View cards</a>
          </div>
        </div>
      `, "sheet-dialog");
    }, 650);
  }

  document.getElementById("pinpadGrid")?.addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (errEl) errEl.textContent = "";
    const digit = btn.dataset.digit;
    const action = btn.dataset.action;

    if (digit !== undefined && entered.length < 4) {
      entered += digit;
      syncDots(false);
      if (entered.length === 4) {
        setTimeout(submitPin, 180);
      }
    } else if (action === "back") {
      entered = entered.slice(0, -1);
      syncDots(false);
    } else if (action === "clear") {
      entered = "";
      syncDots(false);
    }
  });
}

function checkout() {
  const cart = getCart();
  if (!cart.length) {
    toast("Your cart is empty", "warning");
    return;
  }
  const grandTotal = cart.reduce((s, x) => s + (x.value + x.fee) * x.qty, 0);
  openPinPadCheckout(cart, grandTotal);
}

/* --------------------------------------------------------------------------
   Cards Page: 3D Flip Front & Back + Dual Credentials + Card Ledger
   -------------------------------------------------------------------------- */
function copyCardText(text, label) {
  navigator.clipboard?.writeText(String(text)).then(() => {
    toast(`${label} copied`, "success");
  }).catch(() => {
    toast(`${label}: ${text}`, "info");
  });
}

function flipOwnedCard(id) {
  const shell = document.getElementById(`card-shell-${id}`);
  const label = document.getElementById(`flip-label-${id}`);
  if (!shell) return;

  // Showing front again does not need PIN
  if (shell.classList.contains("is-flipped")) {
    shell.classList.remove("is-flipped");
    if (label) label.textContent = "Turn card to back";
    return;
  }

  const savedPin = getUserPin();
  if (!savedPin) {
    toast("Set your 4-digit transaction PIN in Profile first", "warning");
    return;
  }
  if (typeof isAccountLocked === "function" && isAccountLocked()) {
    toast("Account locked. Contact customer service.", "error");
    return;
  }

  let entered = "";
  showModal(`
    <div class="pinpad-header">
      <div class="pinpad-shield">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>
      </div>
      <h2 id="modalTitle">Enter Transaction PIN</h2>
      <p>Confirm to view card security details</p>
    </div>
    <div class="pin-dots" id="pinDots">
      <div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div><div class="pin-dot"></div>
    </div>
    <div class="pinpad-error" id="pinpadError"></div>
    <div class="pinpad-grid" id="pinpadGrid">
      <button type="button" class="pin-key" data-digit="1">1</button>
      <button type="button" class="pin-key" data-digit="2">2</button>
      <button type="button" class="pin-key" data-digit="3">3</button>
      <button type="button" class="pin-key" data-digit="4">4</button>
      <button type="button" class="pin-key" data-digit="5">5</button>
      <button type="button" class="pin-key" data-digit="6">6</button>
      <button type="button" class="pin-key" data-digit="7">7</button>
      <button type="button" class="pin-key" data-digit="8">8</button>
      <button type="button" class="pin-key" data-digit="9">9</button>
      <button type="button" class="pin-key pin-key--fn" data-action="clear">Clear</button>
      <button type="button" class="pin-key" data-digit="0">0</button>
      <button type="button" class="pin-key pin-key--fn" data-action="del">⌫</button>
    </div>
    <p class="pinpad-secure-note">Card details stay protected until PIN is verified</p>
  `, "pinpad-dialog");

  const dots = document.querySelectorAll("#pinDots .pin-dot");
  const errEl = document.getElementById("pinpadError");
  function syncDots(isError = false) {
    dots.forEach((d, idx) => {
      d.classList.toggle("filled", idx < entered.length);
      d.classList.toggle("error", isError);
    });
  }
  function trySubmit() {
    if (entered !== savedPin) {
      const fails = (typeof recordPinFail === "function") ? recordPinFail() : 0;
      if (typeof isAccountLocked === "function" && isAccountLocked()) {
        closePesniComModal();
        toast("Account locked after 3 failed PIN attempts.", "error");
        return;
      }
      const left = Math.max(0, 3 - fails);
      if (errEl) errEl.textContent = left > 0
        ? `Incorrect PIN. ${left} attempt${left === 1 ? "" : "s"} left.`
        : "Account locked.";
      syncDots(true);
      setTimeout(() => { entered = ""; syncDots(false); }, 400);
      return;
    }
    if (typeof clearPinFails === "function") clearPinFails();
    closePesniComModal();
    shell.classList.add("is-flipped");
    if (label) label.textContent = "Show card front";
    toast("Card details unlocked", "success");
  }
  document.getElementById("pinpadGrid")?.querySelectorAll(".pin-key").forEach(btn => {
    btn.addEventListener("click", () => {
      const digit = btn.dataset.digit;
      const action = btn.dataset.action;
      if (digit !== undefined && entered.length < 4) {
        entered += digit;
        syncDots();
        if (entered.length === 4) setTimeout(trySubmit, 120);
      } else if (action === "del") {
        entered = entered.slice(0, -1);
        syncDots();
      } else if (action === "clear") {
        entered = "";
        syncDots();
      }
    });
  });
}

function renderOwnedCards() {
  const target = document.getElementById("ownedCards");
  if (!target) return;
  const cards = getCards();
  const total = cardsTotalBalance();
  const totalEl = document.getElementById("cardsWalletTotal");
  if (totalEl) totalEl.textContent = money(total);
  const countEl = document.getElementById("ownedCardCount");
  if (countEl) countEl.textContent = `${cards.length} active card${cards.length === 1 ? "" : "s"}`;

  if (!cards.length) {
    target.innerHTML = `<div class="empty-state-card"><div class="empty-icon"><img alt="" class="nav-icon" src="assets/icons/cards.svg"/></div><h3>No purchased cards yet</h3><p>Cards you successfully purchase from the PesniCom store will appear here. </p><a class="card-button" href="index.html">Go to store</a></div>`;
  } else {
    target.innerHTML = cards.map(c => {
      const formattedPan = String(c.number || "").replace(/(.{4})/g, "$1 ").trim();
      const cvv = c.cvv || "482";
      const portalNum = c.portalNumber || `PCN-${String(c.number || "48291044").slice(-8, -4)}-${String(c.number || "48291044").slice(-4)}`;
      const portalCode = c.portalSecurityCode || "739204";
      const txList = Array.isArray(c.transactions) ? c.transactions : [];
      const deductionsHTML = txList.length
        ? txList.map(t => `<div class="card-ledger-row"><span>${esc(t.merchant)} · ${new Date(t.createdAt).toLocaleDateString()}</span><strong>−${money(t.amount)}</strong></div>`).join("")
        : `<p class="card-ledger-empty">No deductions yet. Spending on gateways or PesniCom portal will be recorded here.</p>`;

      return `
      <article class="owned-card-shell" id="card-shell-${c.id}">
        <div class="card-flip-scene">
          <div class="card-flip-inner">
            <!-- CARD FRONT -->
            <div class="card-face card-face--front" style="background-image: url('${esc(c.image)}')">
              <div class="card-front-top">
                <div class="card-brand-lockup">
                  <img src="assets/logo.svg" alt="PesniCom">
                  <span class="card-brand-text">PesniCom</span>
                </div>
                <span class="card-virtual-pill">Virtual Card</span>
              </div>

              <div class="card-front-middle">
                <div class="card-purpose-label">${esc(c.name)}</div>
                <div class="card-value-display">${money(c.value ?? c.originalBalance ?? c.balance)}</div>
              </div>

              <div class="card-front-bottom">
                <div class="card-expiry-block">
                  <span>VALID THRU</span>
                  <strong>${esc(c.expiry)}</strong>
                </div>
                <div class="card-network-corner">
                  ${networkBadgeHTML(c.network || "VISA", true)}
                </div>
              </div>
            </div>

            <!-- CARD BACK -->
            <div class="card-face card-face--back">
              <div class="card-magstripe"></div>
              <div class="card-back-body">
                <div class="card-credential-block">
                  <div class="card-credential-head">
                    <span>Online Gateways (Paystack, Flutterwave, Amazon)</span>
                    <button type="button" class="card-copy-mini" onclick="copyCardText('${esc(c.number)}', 'Card number')">Copy</button>
                  </div>
                  <div class="card-pan-row">
                    <span class="card-pan-digits">${esc(formattedPan)}</span>
                    <span class="card-sec-pills"><span>EXP <b>${esc(c.expiry)}</b></span><span>CVV <b>${esc(cvv)}</b></span></span>
                  </div>
                </div>

                <div class="card-credential-block card-portal-block">
                  <div class="card-credential-head">
                    <span>PesniCom Nigeria Payment Portal</span>
                    <button type="button" class="card-copy-mini" onclick="copyCardText('${esc(portalNum)}', 'Portal Card ID')">Copy</button>
                  </div>
                  <div class="card-pan-row">
                    <span class="card-pan-digits">${esc(portalNum)}</span>
                    <span class="card-sec-pills"><span>SEC CODE <b>${esc(portalCode)}</b></span></span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="card-flip-bar">
          <button type="button" class="card-flip-btn" onclick="flipOwnedCard('${c.id}')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>
            <span id="flip-label-${c.id}">Turn card to back</span>
          </button>
        </div>

        <div class="card-ledger-panel">
          <div class="card-ledger-top">
            <span>Current Card Balance</span>
            <strong>${money(c.balance)}</strong>
          </div>
          <div class="card-ledger-title">Card Deductions History</div>
          <div class="card-ledger-list">${deductionsHTML}</div>
        </div>
      </article>
    `;
    }).join("");
  }
  icons();
  updateBadges();
}

function activityIconSVG(item) {
  if (item.status === "declined") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>`;
  }
  if (item.type === "fund") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`;
  }
  if (item.type === "pos") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18M7 15h4M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M16 14h2"/></svg>`;
}

function renderActivity() {
  const pendingEl = document.getElementById("pendingRequests"), listEl = document.getElementById("activityHistory");
  const pending = getActivity().filter(a => a.type === "pos" && a.status === "pending");
  if (pendingEl) {
    pendingEl.innerHTML = pending.length
      ? pending.map(a => `<article class="request-card"><div class="request-heading"><div class="activity-icon">${activityIconSVG(a)}</div><div><strong>${esc(a.merchant)}</strong><span>POS payment request · ${new Date(a.createdAt).toLocaleString()}</span></div><span class="status-pill pending">Awaiting confirmation</span></div><div class="request-details"><div><span>Pay to account</span><strong>${esc(a.destinationName)} · ${esc(a.destinationAccount)}</strong></div><div><span>Charge card</span><strong>**** ${a.cardLast4}</strong></div><div><span>Amount requested</span><strong>${money(a.amount)}</strong></div></div><div class="request-actions"><button class="decline-button" onclick="resolvePayment('${a.id}',false)">Decline</button><button class="primary-button" onclick="resolvePayment('${a.id}',true)">Confirm payment</button></div></article>`).join("")
      : `<div class="empty-state-card compact"><div class="empty-icon"></div><h3>No pending payment requests</h3><p>When a PesniCom POS sends a payment request, it will appear here for your confirmation.</p></div>`;
  }

  const history = getActivity().filter(a => a.status !== "pending");
  if (listEl) {
    listEl.innerHTML = history.length
      ? history.map(a => `<div class="activity-item"><div class="activity-icon" aria-hidden="true">${activityIconSVG(a)}</div><div><strong>${esc(a.title)}</strong><span>${esc(a.description || "")} · ${new Date(a.createdAt).toLocaleString()}</span></div><div class="activity-amount ${a.type === "pos" || a.type === "purchase" ? "negative" : ""}">${a.status === "success" && (a.type === "pos" || a.type === "purchase") ? "−" : a.status === "success" ? "+" : ""}${a.status === "declined" ? "—" : money(a.amount)}</div><span class="status-pill ${a.status}">${a.status}</span></div>`).join("")
      : `<p class="muted-note">Confirmed payments, wallet deposits, and card purchases will be listed here.</p>`;
  }
  icons();
}

function simulatePosRequest() { const merchant = document.getElementById("posMerchant")?.value.trim(), dest = document.getElementById("posDestination")?.value.trim(), account = document.getElementById("posAccount")?.value.trim(), amount = Number(document.getElementById("posAmount")?.value), cardId = document.getElementById("posCard")?.value; const card = getCards().find(c => c.id === cardId); if (!merchant || !dest || !account || !Number.isFinite(amount) || amount <= 0 || !card) { toast("Complete the payment details and select a card", "warning"); return; } if (amount > card.balance) { toast("This card does not have enough balance", "error"); return; } const activity = getActivity(); activity.unshift({ id: `pos_${Date.now()}`, type: "pos", title: `Payment to ${merchant}`, merchant, destinationName: dest, destinationAccount: account, cardId: card.id, cardLast4: card.number.slice(-4), amount, status: "pending", createdAt: new Date().toISOString() }); saveActivity(activity); document.getElementById("posRequestForm")?.reset(); renderActivity(); toast("Payment request created. Confirm it below.", "info"); }
function resolvePayment(id, approved) { const activity = getActivity(), request = activity.find(a => a.id === id); if (!request || request.status !== "pending") return; if (!approved) { request.status = "declined"; request.title = `Payment declined · ${request.merchant}`; request.description = `Card ending ${request.cardLast4}`; saveActivity(activity); renderActivity(); toast("Payment request declined", "warning"); return; } const cards = getCards(), card = cards.find(c => c.id === request.cardId); if (!card || card.balance < request.amount) { toast("The selected card no longer has enough balance", "error"); return; } card.balance -= request.amount; card.transactions = card.transactions || []; card.transactions.unshift({ merchant: request.merchant, amount: request.amount, createdAt: new Date().toISOString(), destination: request.destinationName }); request.status = "success"; request.title = `Payment to ${request.merchant}`; request.description = `Paid from card ending ${request.cardLast4} to ${request.destinationName}`; request.completedAt = new Date().toISOString(); setCards(cards); saveActivity(activity); renderActivity(); updateBadges(); toast("Payment confirmed. Card balance updated.", "success"); }
function setupPosForm() { const select = document.getElementById("posCard"); if (!select) return; const cards = getCards(); select.innerHTML = cards.length ? cards.map(c => `<option value="${c.id}">${esc(c.name)} · **** ${c.number.slice(-4)} · ${money(c.balance)}</option>`).join("") : `<option value="">Purchase a card first</option>`; select.disabled = !cards.length; document.getElementById("sendPosRequest")?.addEventListener("click", simulatePosRequest); }

/* --------------------------------------------------------------------------
   Profile Page: Virtual Bank Account Funding & 4-Digit PIN Setup
   -------------------------------------------------------------------------- */

/* --------------------------------------------------------------------------
   Session / device audit logs
   -------------------------------------------------------------------------- */
function getSessionLogs() {
  return currentAccount()?.sessionLogs || [];
}
function saveSessionLogs(list) {
  updateCurrentAccount({ sessionLogs: (list || []).slice(0, 40) });
}
function recordSessionLogin() {
  const session = getSession();
  if (!session) return;
  const ua = navigator.userAgent || "Unknown device";
  let device = "Web browser";
  if (/iPhone|iPad/i.test(ua)) device = "iPhone / iPad";
  else if (/Android/i.test(ua)) device = "Android device";
  else if (/Mac/i.test(ua)) device = "Mac";
  else if (/Windows/i.test(ua)) device = "Windows PC";
  else if (/Linux/i.test(ua)) device = "Linux";
  const entry = {
    id: "log_" + Date.now(),
    device,
    userAgent: ua.slice(0, 120),
    ipHint: "This device",
    at: new Date().toISOString(),
    current: true
  };
  const logs = getSessionLogs().map(l => ({ ...l, current: false }));
  logs.unshift(entry);
  saveSessionLogs(logs);
}
function renderSessionLogs() {
  const el = document.getElementById("sessionLogs");
  if (!el) return;
  let logs = getSessionLogs();
  if (!logs.length) {
    const session = getSession();
    if (session) {
      recordSessionLogin();
      logs = getSessionLogs();
    }
  }
  if (!logs.length) {
    el.innerHTML = `<div class="empty-state-card compact"><h3>No session logs yet</h3><p>Sign-ins from this browser will appear here for audit.</p></div>`;
    return;
  }
  el.innerHTML = logs.map(l => {
    const when = new Date(l.at);
    const whenStr = when.toLocaleString();
    return `<article class="log-row ${l.current ? "log-current" : ""}">
      <div class="log-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg></div>
      <div class="log-body">
        <strong>${esc(l.device)}${l.current ? " · This device" : ""}</strong>
        <span>${esc(l.userAgent)}</span>
      </div>
      <div class="log-meta">${esc(whenStr)}</div>
    </article>`;
  }).join("");
}

function maskEmail(email) {
  if (!email || !email.includes("@")) return "****@****.***";
  return email.replace(/(.{1}).*(@.{1}).*(\..+)/, "$1****$2****$3");
}


function renderProfile() {
  const session = getSession();
  const acc = currentAccount();
  const img = document.getElementById("profilePhoto");
  const input = document.getElementById("photoInput");
  const saved = acc?.profilePhoto || "";
  if (img && saved) img.src = saved;
  if (session) {
    const nameEl = document.getElementById("profileFullName") || document.querySelector(".profile-identity h2");
    if (nameEl) nameEl.textContent = (acc?.name || session.name || "User");
    const emailMasked = document.getElementById("profileEmailMasked");
    if (emailMasked) emailMasked.textContent = maskEmail(session.email || "");
  }
  const acct = getUserBankAccount();
  const acctEl = document.getElementById("profileAcctMasked");
  const verified = isIdentityVerified();
  const STAR_MASK = "**********";
  if (acctEl) { acctEl.textContent = STAR_MASK; acctEl.classList.add("masked"); }

  const verifiedBadge = document.getElementById("identityVerifiedBadge");
  const verifyNudge = document.getElementById("verifyNudge");
  if (verified) {
    if (verifiedBadge) verifiedBadge.style.display = "flex";
    if (verifyNudge) verifyNudge.style.display = "none";
  } else {
    if (verifiedBadge) verifiedBadge.style.display = "none";
  }

  const phoneStatus = document.getElementById("phoneStatus");
  const ninStatus = document.getElementById("ninStatus");
  if (phoneStatus) {
    if (verified) {
      phoneStatus.innerHTML = '<span class="status-verified-inline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg> Verified</span>';
      phoneStatus.classList.remove("not-verified");
    } else { phoneStatus.textContent = "Not verified"; phoneStatus.classList.add("not-verified"); }
  }
  if (ninStatus) {
    if (verified) {
      ninStatus.innerHTML = '<span class="status-verified-inline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg> Verified</span>';
      ninStatus.classList.remove("not-verified");
    } else { ninStatus.textContent = "Not verified"; ninStatus.classList.add("not-verified"); }
  }

  let acctRevealed = false;
  const revealBtn = document.getElementById("revealAcctBtn");
  if (revealBtn) {
    revealBtn.textContent = "Reveal account number";
    const fresh = revealBtn.cloneNode(true);
    revealBtn.parentNode.replaceChild(fresh, revealBtn);
    fresh.addEventListener("click", () => {
      if (!isIdentityVerified()) {
        document.getElementById("verifyNudge")?.classList.add("show");
        toast("Phone and NIN not verified. Kindly verify first.", "warning");
        return;
      }
      const el = document.getElementById("profileAcctMasked");
      const a = getUserBankAccount();
      acctRevealed = !acctRevealed;
      if (acctRevealed) {
        if (el) { el.textContent = a.accountNumber; el.classList.remove("masked"); }
        fresh.textContent = "Hide account number";
        toast("Account number revealed", "info");
      } else {
        if (el) { el.textContent = STAR_MASK; el.classList.add("masked"); }
        fresh.textContent = "Reveal account number";
        toast("Account number hidden", "info");
      }
    });
  }

  const existingPin = getUserPin();
  const pinDot = document.getElementById("pinDot");
  const pinHint = document.getElementById("pinSetHint");
  const pinTitle = document.getElementById("pinSetTitle");
  if (existingPin) {
    if (pinDot) pinDot.classList.add("is-set");
    if (pinHint) pinHint.innerHTML = '<span class="pin-status-dot is-set"></span>PIN active';
    if (pinTitle) pinTitle.textContent = "Change PIN";
  } else {
    if (pinDot) pinDot.classList.remove("is-set");
    if (pinHint) pinHint.innerHTML = '<span class="pin-status-dot"></span>Not set';
    if (pinTitle) pinTitle.textContent = "Set PIN";
  }

  input?.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast("Choose an image file", "warning"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      updateCurrentAccount({ profilePhoto: reader.result });
      document.querySelectorAll(".avatar, .profile-photo").forEach(el => { el.src = reader.result; });
      toast("Profile picture updated", "success");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("keepSignedInBtn")?.addEventListener("click", () => {
    const s = getSession();
    if (!s) return;
    s.keepLoggedIn = true; s.needsPassword = false; s.lastActiveAt = Date.now();
    localStorage.setItem("pesnicomSession", JSON.stringify(s));
    toast("You will stay signed in on this device", "success");
  });

  document.getElementById("logoutButton")?.addEventListener("click", () => {
    if (confirm("Log out of this account?")) {
      clearSession();
      toast("You are signed out.", "info");
      setTimeout(() => { location.href = "login.html"; }, 600);
    }
  });

  document.getElementById("deleteAccountButton")?.addEventListener("click", () => {
    if (confirm("Delete this account and permanently clear its data from this browser?")) {
      const session = getSession();
      if (session?.email) {
        const db = getAccountsDB();
        delete db[normalizeEmail(session.email)];
        saveAccountsDB(db);
      }
      clearSession();
      toast("Account data cleared", "info");
      setTimeout(() => { location.href = "login.html"; }, 800);
    }
  });

  const bankNameEl = document.getElementById("userBankName");
  if (bankNameEl) {
    bankNameEl.textContent = acct.bankName;
    const acctNumEl = document.getElementById("userAccountNumber");
    const acctNameEl = document.getElementById("userAccountName");
    if (acctNumEl) acctNumEl.textContent = verified ? acct.accountNumber : "**********";
    if (acctNameEl) acctNameEl.textContent = acct.accountName;
  }
}

function setupWalletToggle() {
  const btn = document.getElementById("walletToggle"), amount = document.getElementById("walletAmount");
  if (!btn || !amount) return;
  let hidden = false;
  const render = () => {
    amount.dataset.hidden = hidden ? "1" : "0";
    amount.textContent = hidden ? "********" : money(getWalletBalance());
    btn.innerHTML = `<img class="nav-icon" src="assets/icons/${hidden ? "eye-off" : "eye"}.svg" alt="">`;
    btn.setAttribute("aria-label", hidden ? "Show wallet balance" : "Hide wallet balance");
  };
  btn.addEventListener("click", () => { hidden = !hidden; render(); });
  render();
}

function updateWelcomeGreeting() {
  const heading = document.getElementById("welcomeGreeting");
  if (!heading) return;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greeting = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
  const session = getSession();
  const firstName = (session?.name || "there").split(" ")[0];
  heading.innerHTML = `${greeting}, ${firstName}<span>.</span>`;
  // Desktop welcome avatar
  const av = document.getElementById("welcomeAvatar");
  if (av) {
    const photo = currentAccount()?.profilePhoto || localStorage.getItem("pesnicomProfilePhoto");
    if (photo) av.src = photo;
    av.alt = firstName;
  }
}

function icons() {}

document.addEventListener("DOMContentLoaded", () => {
  const sessionNow = getSession();
  const path = (location.pathname || "").split("/").pop() || "";
  const isAuthPage = /^(login|signup|forgot-password)\.html$/i.test(path);
  // Production auth gate: app pages require a session
  if (!sessionNow && !isAuthPage) {
    location.href = "login.html";
    return;
  }
  if (sessionNow && !isAuthPage) {
    if (sessionNow.needsPassword) {
      sessionStorage.setItem("pesnicomNeedsPassword", "1");
      location.href = "login.html?reauth=1";
      return;
    }
    touchSession();
  }
  if (sessionNow && !sessionNow.needsPassword && isAuthPage) {
    location.href = "index.html";
    return;
  }

  document.addEventListener("visibilitychange", () => {
    const s = getSession();
    if (s) touchSession();
  });

  const loader = document.querySelector(".page-preloader");
  if (loader) setTimeout(() => loader.classList.add("done"), 550);
  updateBadges();

  const menu = document.getElementById("menuToggle");
  const panel = document.getElementById("menuPanel");
  menu?.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("click", (e) => {
    if (panel && !e.target.closest(".menu-wrap")) panel.classList.remove("open");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePesniComModal();
  });

  document.querySelectorAll(".filter").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".filter").forEach((x) => x.classList.toggle("active", x === b));
      renderProducts();
    });
  });

  document.getElementById("searchInput")?.addEventListener("input", renderProducts);

  if (document.getElementById("useCaseGallery") || document.getElementById("products")) renderProducts();
  if (document.getElementById("cartList")) renderCart();
  document.getElementById("checkout")?.addEventListener("click", checkout);
  if (document.getElementById("ownedCards")) renderOwnedCards();
  if (document.getElementById("activityHistory")) renderActivity();
  if (document.getElementById("posCard")) setupPosForm();

  renderProfile();
  setupWalletToggle();
  updateWelcomeGreeting();
  renderSessionLogs();
  // Apply saved profile photo everywhere (topbar avatar included)
  const accPhoto = currentAccount()?.profilePhoto;
  if (accPhoto) {
    document.querySelectorAll(".avatar, .profile-photo").forEach(el => { el.src = accPhoto; });
  }
  icons();
});
