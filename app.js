const PRODUCTS = window.PESNICOM_PRODUCTS || [];
const USE_CASES = window.PESNICOM_USE_CASES || [];
const money = n => "₦\u00a0" + Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const read = (key, fallback = []) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const getCart = () => read("pesnicomCart", []);
const getCards = () => read("pesnicomOwnedCards", []);
const getActivity = () => read("pesnicomActivity", []);
const saveActivity = list => write("pesnicomActivity", list);
const walletBalance = () => getCards().reduce((sum, card) => sum + Number(card.balance || 0), 0);
const countCart = cart => cart.reduce((s, x) => s + x.qty, 0);

const itemKeyOf = item => String(item?.key ?? item?.id ?? "");

/* --------------------------------------------------------------------------
   Session / demo auth helpers
   -------------------------------------------------------------------------- */
function getSession() {
  try {
    const raw = localStorage.getItem("pesnicomSession");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearSession() {
  localStorage.removeItem("pesnicomSession");
  sessionStorage.setItem("pesnicomLoggedOut", "1");
}

function requireSessionOptional() {
  return getSession();
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg) { const el = document.getElementById("toast"); if (!el) return; el.textContent = msg; el.classList.add("show"); clearTimeout(window.pesnicomToastTimer); window.pesnicomToastTimer = setTimeout(() => el.classList.remove("show"), 2400); }
function updateBadges() { const count = countCart(getCart()); document.querySelectorAll("[data-cart-count]").forEach(el => el.textContent = count); document.querySelectorAll("[data-wallet-balance]").forEach(el => el.textContent = money(walletBalance())); }
function playCartSound() { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ctx = new C(), now = ctx.currentTime; [880, 1174].forEach((freq, i) => { const osc = ctx.createOscillator(), gain = ctx.createGain(); osc.type = "sine"; osc.frequency.setValueAtTime(freq, now + i * .075); gain.gain.setValueAtTime(.0001, now + i * .075); gain.gain.exponentialRampToValueAtTime(.075, now + i * .075 + .012); gain.gain.exponentialRampToValueAtTime(.0001, now + i * .075 + .12); osc.connect(gain); gain.connect(ctx.destination); osc.start(now + i * .075); osc.stop(now + i * .075 + .13); }); setTimeout(() => ctx.close(), 350); } catch (e) {} }
function buttonFeedback(button, doneText = "Added") { if (!button || button.dataset.busy === "1") return; button.dataset.busy = "1"; const original = button.innerHTML; button.disabled = true; button.classList.add("is-loading"); button.innerHTML = '<span class="mini-spinner"></span>'; setTimeout(() => { button.classList.remove("is-loading"); button.classList.add("is-done"); button.innerHTML = "✓"; setTimeout(() => { button.classList.remove("is-done"); button.innerHTML = original; button.disabled = false; delete button.dataset.busy; }, 650); }, 430); }

function networkBadgeHTML(network) {
  const net = String(network || "VISA");
  if (net === "Mastercard") {
    return `<span class="cart-network-row" title="Mastercard"><span class="net-badge net-badge--mc"><i></i><b></b></span><span class="cart-network-label">Mastercard</span></span>`;
  }
  if (net === "Verve") {
    return `<span class="cart-network-row" title="Verve"><span class="net-badge net-badge--verve">VERVE</span><span class="cart-network-label">Verve</span></span>`;
  }
  return `<span class="cart-network-row" title="VISA"><span class="net-badge net-badge--visa">VISA</span><span class="cart-network-label">Card</span></span>`;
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
  write("pesnicomCart", cart);
  updateBadges();
  buttonFeedback(button);
  playCartSound();
  toast(`${p.name} added to your cart`);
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
    write("pesnicomCart", cart);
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
      write("pesnicomCart", getCart().filter(x => itemKeyOf(x) !== targetKey));
      renderCart();
      updateBadges();
    }, 430);
  } else {
    write("pesnicomCart", getCart().filter(x => itemKeyOf(x) !== targetKey));
    renderCart();
    updateBadges();
  }
}

function moneyAmount(n) {
  return money(Number(n) || 0);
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
      toast("Enter an amount of at least ₦500");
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
    write("pesnicomCart", cart);
    updateBadges();
    buttonFeedback(addBtn);
    playCartSound();
    toast(`${useCase.short} (${selectedNetwork}) · ${money(amount)} added`);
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
          ${networkBadgeHTML(x.network)}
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

function makeCard(p) {
  const n = String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(1000 + Math.random() * 9000));
  const now = new Date(), exp = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return { id: `tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, productId: p.id, name: p.name, network: p.network || "VISA", value: p.value, originalBalance: p.value, balance: p.value, fee: p.fee, image: p.image, number: n, expiry: `${String(exp.getMonth() + 1).padStart(2, "0")}/${String(exp.getFullYear()).slice(-2)}`, createdAt: new Date().toISOString(), transactions: [] };
}

function checkout() {
  const cart = getCart();
  if (!cart.length) { toast("Your cart is empty"); return; }
  if (!confirm(`Confirm purchase of ${countCart(cart)} card(s) for ${money(cart.reduce((s, x) => s + (x.value + x.fee) * x.qty, 0))}?`)) return;
  const cards = getCards(), activity = getActivity();
  cart.forEach(item => {
    for (let i = 0; i < item.qty; i++) {
      const card = makeCard(item);
      cards.push(card);
      activity.unshift({ id: `act_${Date.now()}_${Math.random()}`, type: "purchase", title: `${card.name} card purchased`, description: `${card.network} · Card ending ${card.number.slice(-4)}`, amount: card.value + card.fee, status: "success", createdAt: new Date().toISOString(), cardId: card.id });
    }
  });
  write("pesnicomOwnedCards", cards);
  saveActivity(activity);
  write("pesnicomCart", []);
  updateBadges();
  toast("Purchase complete. Your new card is ready.");
  setTimeout(() => location.href = "cards.html", 700);
}

function renderOwnedCards() {
  const target = document.getElementById("ownedCards");
  if (!target) return;
  const cards = getCards();
  const total = cards.reduce((s, c) => s + Number(c.balance || 0), 0);
  const totalEl = document.getElementById("cardsWalletTotal");
  if (totalEl) totalEl.textContent = money(total);
  const countEl = document.getElementById("ownedCardCount");
  if (countEl) countEl.textContent = `${cards.length} active card${cards.length === 1 ? "" : "s"}`;

  if (!cards.length) {
    target.innerHTML = `<div class="empty-state-card"><div class="empty-icon"></div><h3>No purchased cards yet</h3><p>Cards you successfully purchase from the PesniCom store will appear here with their card number, expiry date and balance.</p><a class="primary-button" href="index.html">Go to store</a></div>`;
  } else {
    target.innerHTML = cards.map(c => `
      <article class="owned-card">
        <div class="owned-card-visual" style="background-image: url('${esc(c.image)}')">
          <div class="owned-brand">pesnicom.</div>
          <div class="owned-name">${esc(c.name)}</div>
          <div class="owned-number" id="number-${c.id}">•••• •••• •••• ${c.number.slice(-4)}</div>
          <div class="owned-bottom"><span>EXPIRES ${c.expiry}</span><strong>${money(c.balance)}</strong></div>
        </div>
        <div class="owned-card-actions">
          <button class="secondary-button" onclick="toggleCardNumber('${c.id}')"><span id="reveal-label-${c.id}">Show number</span></button>
          <button class="info-button" aria-label="Card details" onclick="openOwnedCardInfo('${c.id}')"><span>Details</span></button>
        </div>
      </article>
    `).join("");
  }
  icons();
  updateBadges();
}

function ensureModal() { let modal = document.getElementById("pesnicomModal"); if (!modal) { modal = document.createElement("div"); modal.id = "pesnicomModal"; modal.className = "pesnicom-modal"; modal.innerHTML = '<div class="modal-backdrop" onclick="closePesniComModal()"></div><section class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><button class="modal-close" aria-label="Close details" onclick="closePesniComModal()"></button><div id="modalContent"></div></section>'; document.body.appendChild(modal); } return modal; }
function showModal(html) { const modal = ensureModal(); document.getElementById("modalContent").innerHTML = html; modal.classList.add("open"); document.body.classList.add("modal-open"); icons(); }
function closePesniComModal() { document.getElementById("pesnicomModal")?.classList.remove("open"); document.body.classList.remove("modal-open"); }
function addFromModal(id, button) { addToCart(id, button); setTimeout(closePesniComModal, 1100); }
function openOwnedCardInfo(id) { const c = getCards().find(x => x.id === id); if (!c) return; const deductions = c.transactions?.length ? c.transactions.map(t => `<div class="deduction-row"><span>${esc(t.merchant)} · ${new Date(t.createdAt).toLocaleDateString()}</span><strong>−${money(t.amount)}</strong></div>`).join("") : `<p class="muted-note">No deductions yet. Payments made with this card will appear here.</p>`; showModal(`<div class="modal-kicker">YOUR PESNICOM CARD</div><h2 id="modalTitle">${esc(c.name)}</h2><p class="modal-description">Your purchased prepaid card details and spending activity.</p><div class="modal-value-row"><span>Card number</span><strong class="modal-card-number">${c.number.replace(/(.{4})/g, "$1 ").trim()}</strong></div><div class="modal-value-row"><span>Expiry date</span><strong>${c.expiry}</strong></div><div class="modal-value-row"><span>Available balance</span><strong>${money(c.balance)}</strong></div><div class="modal-value-row"><span>Card status</span><strong>Active</strong></div><h3 class="modal-subheading">Card deductions</h3><div class="modal-deductions">${deductions}</div>`); }
function toggleCardNumber(id) { const c = getCards().find(x => x.id === id); if (!c) return; const el = document.getElementById(`number-${id}`), label = document.getElementById(`reveal-label-${id}`), revealed = el.dataset.revealed !== "1"; el.textContent = revealed ? c.number.replace(/(.{4})/g, "$1 ").trim() : `•••• •••• •••• ${c.number.slice(-4)}`; el.dataset.revealed = revealed ? "1" : "0"; label.textContent = revealed ? "Hide number" : "Show number"; icons(); }

function activityIconSVG(item) {
  if (item.status === "declined") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>`;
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
      ? pending.map(a => `<article class="request-card"><div class="request-heading"><div class="activity-icon">${activityIconSVG(a)}</div><div><strong>${esc(a.merchant)}</strong><span>POS payment request · ${new Date(a.createdAt).toLocaleString()}</span></div><span class="status-pill pending">Awaiting confirmation</span></div><div class="request-details"><div><span>Pay to account</span><strong>${esc(a.destinationName)} · ${esc(a.destinationAccount)}</strong></div><div><span>Charge card</span><strong>•••• ${a.cardLast4}</strong></div><div><span>Amount requested</span><strong>${money(a.amount)}</strong></div></div><div class="request-actions"><button class="decline-button" onclick="resolvePayment('${a.id}',false)">Decline</button><button class="primary-button" onclick="resolvePayment('${a.id}',true)">Confirm payment</button></div></article>`).join("")
      : `<div class="empty-state-card compact"><div class="empty-icon"></div><h3>No pending payment requests</h3><p>When a PesniCom POS sends a payment request, it will appear here for your confirmation.</p></div>`;
  }

  const history = getActivity().filter(a => a.status !== "pending");
  if (listEl) {
    listEl.innerHTML = history.length
      ? history.map(a => `<div class="activity-item"><div class="activity-icon" aria-hidden="true">${activityIconSVG(a)}</div><div><strong>${esc(a.title)}</strong><span>${esc(a.description || "")} · ${new Date(a.createdAt).toLocaleString()}</span></div><div class="activity-amount ${a.type === "pos" ? "negative" : ""}">${a.status === "success" && a.type === "pos" ? "−" : a.status === "success" ? "+" : ""}${a.status === "declined" ? "—" : money(a.amount)}</div><span class="status-pill ${a.status}">${a.status}</span></div>`).join("")
      : `<p class="muted-note">Confirmed payments and card purchases will be listed here.</p>`;
  }
  icons();
}

function simulatePosRequest() { const merchant = document.getElementById("posMerchant")?.value.trim(), dest = document.getElementById("posDestination")?.value.trim(), account = document.getElementById("posAccount")?.value.trim(), amount = Number(document.getElementById("posAmount")?.value), cardId = document.getElementById("posCard")?.value; const card = getCards().find(c => c.id === cardId); if (!merchant || !dest || !account || !Number.isFinite(amount) || amount <= 0 || !card) { toast("Complete the payment details and select a card"); return; } if (amount > card.balance) { toast("This card does not have enough balance"); return; } const activity = getActivity(); activity.unshift({ id: `pos_${Date.now()}`, type: "pos", title: `Payment to ${merchant}`, merchant, destinationName: dest, destinationAccount: account, cardId: card.id, cardLast4: card.number.slice(-4), amount, status: "pending", createdAt: new Date().toISOString() }); saveActivity(activity); document.getElementById("posRequestForm")?.reset(); renderActivity(); toast("Payment request created. Confirm it below."); }
function resolvePayment(id, approved) { const activity = getActivity(), request = activity.find(a => a.id === id); if (!request || request.status !== "pending") return; if (!approved) { request.status = "declined"; request.title = `Payment declined · ${request.merchant}`; request.description = `Card ending ${request.cardLast4}`; saveActivity(activity); renderActivity(); toast("Payment request declined"); return; } const cards = getCards(), card = cards.find(c => c.id === request.cardId); if (!card || card.balance < request.amount) { toast("The selected card no longer has enough balance"); return; } card.balance -= request.amount; card.transactions = card.transactions || []; card.transactions.unshift({ merchant: request.merchant, amount: request.amount, createdAt: new Date().toISOString(), destination: request.destinationName }); request.status = "success"; request.title = `Payment to ${request.merchant}`; request.description = `Paid from card ending ${request.cardLast4} to ${request.destinationName}`; request.completedAt = new Date().toISOString(); write("pesnicomOwnedCards", cards); saveActivity(activity); renderActivity(); updateBadges(); toast("Payment confirmed. Card and wallet balances updated."); }
function setupPosForm() { const select = document.getElementById("posCard"); if (!select) return; const cards = getCards(); select.innerHTML = cards.length ? cards.map(c => `<option value="${c.id}">${esc(c.name)} · •••• ${c.number.slice(-4)} · ${money(c.balance)}</option>`).join("") : `<option value="">Purchase a card first</option>`; select.disabled = !cards.length; document.getElementById("sendPosRequest")?.addEventListener("click", simulatePosRequest); }

function renderProfile() {
  const session = getSession();
  const img = document.getElementById("profilePhoto");
  const input = document.getElementById("photoInput");
  const saved = localStorage.getItem("pesnicomProfilePhoto");
  if (img && saved) img.src = saved;
  if (session) {
    const nameEl = document.querySelector(".profile-identity h2");
    const emailEl = document.querySelector(".profile-identity p");
    const rowName = document.querySelectorAll(".profile-row strong");
    if (nameEl) nameEl.textContent = session.name || "Alex Morgan";
    if (emailEl) emailEl.textContent = session.email || "alex.morgan@example.com";
    if (rowName && rowName[0]) rowName[0].textContent = session.name || "Alex Morgan";
    if (rowName && rowName[1]) rowName[1].textContent = session.email || "alex.morgan@example.com";
  }
  input?.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast("Choose an image file"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      localStorage.setItem("pesnicomProfilePhoto", reader.result);
      document.querySelectorAll(".avatar, .profile-photo").forEach(el => { el.src = reader.result; });
      toast("Profile picture updated");
    };
    reader.readAsDataURL(file);
  });
  document.getElementById("logoutButton")?.addEventListener("click", () => {
    if (confirm("Log out of this demo session?")) { clearSession(); toast("You are signed out."); setTimeout(() => { location.href = "login.html"; }, 600); }
  });
  document.getElementById("deleteAccountButton")?.addEventListener("click", () => {
    if (confirm("Delete this demo account and permanently clear its local cards, activity, cart and profile data from this browser?")) {
      ["pesnicomCart", "pesnicomOwnedCards", "pesnicomActivity", "pesnicomProfilePhoto", "pesnicomSession"].forEach(k => localStorage.removeItem(k));
      toast("Demo account data cleared");
      setTimeout(() => { location.href = "login.html"; }, 800);
    }
  });
}

function setupWalletToggle() { const btn = document.getElementById("walletToggle"), amount = document.getElementById("walletAmount"); if (!btn || !amount) return; let hidden = false; const render = () => { amount.textContent = hidden ? "••••••••" : money(walletBalance()); btn.innerHTML = `<img class="nav-icon" src="assets/icons/${hidden ? "eye-off" : "eye"}.svg" alt="">`; btn.setAttribute("aria-label", hidden ? "Show wallet balance" : "Hide wallet balance"); }; btn.addEventListener("click", () => { hidden = !hidden; render(); }); render(); }

function updateWelcomeGreeting() {
  const heading = document.getElementById("welcomeGreeting");
  if (!heading) return;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greeting = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
  const session = getSession();
  const firstName = (session?.name || "Alex").split(" ")[0];
  heading.innerHTML = `${greeting}, ${firstName}<span>.</span>`;
}

function icons() {}

document.addEventListener("DOMContentLoaded", () => {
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
  icons();
});
