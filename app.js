const STORAGE_KEY = "pocket-ledger-records";

const CATEGORIES = {
  expense: ["餐饮", "交通", "购物", "住房", "娱乐", "学习", "医疗", "其他"],
  income: ["工资", "奖金", "兼职", "理财", "红包", "退款", "其他"]
};

const state = {
  currentType: "expense",
  records: loadRecords(),
  deferredPrompt: null
};

const entryForm = document.querySelector("#entryForm");
const amountInput = document.querySelector("#amountInput");
const categoryInput = document.querySelector("#categoryInput");
const dateInput = document.querySelector("#dateInput");
const noteInput = document.querySelector("#noteInput");
const submitButton = document.querySelector("#submitButton");
const typeButtons = document.querySelectorAll(".segment");

const incomeTotal = document.querySelector("#incomeTotal");
const expenseTotal = document.querySelector("#expenseTotal");
const balanceTotal = document.querySelector("#balanceTotal");
const recordCountLabel = document.querySelector("#recordCountLabel");
const recordList = document.querySelector("#recordList");
const categoryBreakdown = document.querySelector("#categoryBreakdown");
const installButton = document.querySelector("#installButton");

const typeFilter = document.querySelector("#typeFilter");
const categoryFilter = document.querySelector("#categoryFilter");
const dateFilter = document.querySelector("#dateFilter");
const resetFiltersButton = document.querySelector("#resetFiltersButton");
const recordTemplate = document.querySelector("#recordTemplate");

initialize();

function initialize() {
  setDefaultDate();
  renderCategoryOptions();
  renderFilterCategories();
  bindEvents();
  render();
  registerServiceWorker();
}

function bindEvents() {
  typeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.currentType = button.dataset.type;
      typeButtons.forEach((item) => item.classList.toggle("active", item === button));
      renderCategoryOptions();
    });
  });

  entryForm.addEventListener("submit", handleSubmit);
  typeFilter.addEventListener("change", () => {
    renderFilterCategories();
    render();
  });
  categoryFilter.addEventListener("change", render);
  dateFilter.addEventListener("change", render);
  resetFiltersButton.addEventListener("click", resetFilters);

  installButton.addEventListener("click", async () => {
    if (!state.deferredPrompt) {
      return;
    }

    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    installButton.hidden = true;
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    installButton.hidden = false;
  });
}

function handleSubmit(event) {
  event.preventDefault();

  const amount = Number(amountInput.value);
  const note = noteInput.value.trim();
  const date = dateInput.value;

  if (!amount || amount <= 0 || !date) {
    return;
  }

  const record = {
    id: crypto.randomUUID(),
    type: state.currentType,
    amount: roundCurrency(amount),
    category: categoryInput.value,
    date,
    note
  };

  state.records.unshift(record);
  persistRecords();
  entryForm.reset();
  setDefaultDate();
  renderCategoryOptions();
  renderFilterCategories();
  render();
  amountInput.focus();
}

function resetFilters() {
  typeFilter.value = "all";
  categoryFilter.value = "all";
  dateFilter.value = "";
  renderFilterCategories();
  render();
}

function renderCategoryOptions() {
  const categories = CATEGORIES[state.currentType];
  categoryInput.innerHTML = categories.map((category) => `<option value="${category}">${category}</option>`).join("");
}

function renderFilterCategories() {
  const type = typeFilter.value;
  const categories = type === "all"
    ? Array.from(new Set([...CATEGORIES.expense, ...CATEGORIES.income]))
    : CATEGORIES[type];

  const current = categoryFilter.value;
  categoryFilter.innerHTML = [`<option value="all">全部分类</option>`]
    .concat(categories.map((category) => `<option value="${category}">${category}</option>`))
    .join("");

  categoryFilter.value = categories.includes(current) ? current : "all";
}

function render() {
  const filteredRecords = getFilteredRecords();
  const totals = getTotals(state.records);

  incomeTotal.textContent = formatCurrency(totals.income);
  expenseTotal.textContent = formatCurrency(totals.expense);
  balanceTotal.textContent = formatCurrency(totals.income - totals.expense);
  recordCountLabel.textContent = `${filteredRecords.length} 条记录`;

  renderRecords(filteredRecords);
  renderBreakdown();
}

function renderRecords(records) {
  recordList.innerHTML = "";

  if (!records.length) {
    recordList.innerHTML = `<div class="empty-state">还没有符合筛选条件的记录，先记一笔吧。</div>`;
    return;
  }

  const fragment = document.createDocumentFragment();

  records.forEach((record) => {
    const node = recordTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".record-category").textContent = record.category;

    const amountNode = node.querySelector(".record-amount");
    amountNode.textContent = `${record.type === "income" ? "+" : "-"}${formatCurrency(record.amount)}`;
    amountNode.classList.add(record.type);

    node.querySelector(".record-date").textContent = formatDate(record.date);
    node.querySelector(".record-note").textContent = record.note || "无备注";

    node.querySelector(".delete-button").addEventListener("click", () => {
      state.records = state.records.filter((item) => item.id !== record.id);
      persistRecords();
      render();
    });

    fragment.appendChild(node);
  });

  recordList.appendChild(fragment);
}

function renderBreakdown() {
  categoryBreakdown.innerHTML = "";

  const monthPrefix = getLocalDateStamp(new Date()).slice(0, 7);
  const currentMonthExpenses = state.records.filter((record) => (
    record.type === "expense" && record.date.startsWith(monthPrefix)
  ));

  if (!currentMonthExpenses.length) {
    categoryBreakdown.innerHTML = `<div class="empty-state">本月还没有支出数据，开始记录后这里会自动生成概览。</div>`;
    return;
  }

  const totalsByCategory = currentMonthExpenses.reduce((accumulator, record) => {
    accumulator[record.category] = (accumulator[record.category] || 0) + record.amount;
    return accumulator;
  }, {});

  const entries = Object.entries(totalsByCategory).sort((a, b) => b[1] - a[1]);
  const highest = entries[0][1];

  entries.forEach(([category, amount]) => {
    const item = document.createElement("article");
    item.className = "breakdown-item";
    item.innerHTML = `
      <div class="breakdown-row">
        <strong>${category}</strong>
        <span>${formatCurrency(amount)}</span>
      </div>
      <div class="progress-track">
        <div class="progress-bar" style="width: ${(amount / highest) * 100}%"></div>
      </div>
    `;
    categoryBreakdown.appendChild(item);
  });
}

function getFilteredRecords() {
  return state.records.filter((record) => {
    const typeMatches = typeFilter.value === "all" || record.type === typeFilter.value;
    const categoryMatches = categoryFilter.value === "all" || record.category === categoryFilter.value;
    const dateMatches = !dateFilter.value || record.date === dateFilter.value;
    return typeMatches && categoryMatches && dateMatches;
  });
}

function getTotals(records) {
  return records.reduce((accumulator, record) => {
    accumulator[record.type] += record.amount;
    return accumulator;
  }, { income: 0, expense: 0 });
}

function loadRecords() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function persistRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
}

function setDefaultDate() {
  dateInput.value = getLocalDateStamp(new Date());
}

function roundCurrency(amount) {
  return Math.round(amount * 100) / 100;
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY"
  }).format(amount);
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    weekday: "short"
  }).format(date);
}

function getLocalDateStamp(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  try {
    await navigator.serviceWorker.register("./sw.js");
  } catch {
    // Ignore registration failures so the app still works normally.
  }
}
