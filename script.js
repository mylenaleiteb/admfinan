const STORAGE = {
  month: "pf_current_month",
  monthly: "pf_monthly_simple_data",
  legacyMonthly: "pf_monthly_data",
  categories: "pf_categories",
  investments: "pf_investments",
  remoteCachePrefix: "pf_supabase_cache_",
  theme: "pf_theme"
};

const defaultCategories = [
  { id: uid(), name: "Moradia", icon: "🏠", color: "#0f8f7f" },
  { id: uid(), name: "Alimentação", icon: "🛒", color: "#1466d8" },
  { id: uid(), name: "Transporte", icon: "🚌", color: "#6d5dfc" },
  { id: uid(), name: "Lazer", icon: "🎬", color: "#d98a16" },
  { id: uid(), name: "Saúde", icon: "💊", color: "#d64545" }
];

const emptyState = () => ({
  incomes: [],
  fixedExpenses: [],
  variableExpenses: [],
  supermarketExpenses: [],
  supermarketItems: [],
  appointments: [],
  holidays: [],
  menstrualRecords: [],
  tasks: [],
  house: { person1: "", income1: 0, person2: "", income2: 0, total: 0 },
  houseExpenses: { rent: 0, condo: 0, gas: 0, energy: 0, internet: 0 }
});

let state = emptyState();
let notesState = [];
let listsState = [];
const openListIds = new Set();
const listDrafts = new Map();
let categories = [];
let categoryChart;
let investmentAllocationChart;
let investmentEvolutionChart;
let investmentState = { assets: [], movements: [] };
let fixedIncomeCdiBusy = false;
let fixedIncomeCdiAttempt = "";
let fixedIncomeCdiError = "";
let workState = { salaries: [], overtimeHours: 0, overtimeUpdatedAt: "" };
let travelState = { name: "", destination: "", travelDate: "", packingSeeded: false, packingItems: [], itinerary: [] };
let supabaseClient = null;
let currentUser = null;
let remoteReady = false;
let isHydratingRemote = false;
let cloudSaveTimer = null;
let activeMonthKey = "";
let pendingConfirm = null;

const $ = (id) => document.getElementById(id);
const monthName = () => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(`${activeMonthKey || currentMonthKey()}-01T12:00:00`));
const currentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const money = (value) => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const modules = {
  incomes: {
    list: "incomes",
    section: "incomes",
    empty: "Nenhuma entrada cadastrada.",
    saved: "Entrada salva.",
    deleted: "Entrada excluída.",
    formTitle: "incomeFormTitle",
    newTitle: "Nova entrada",
    editTitle: "Editar entrada",
    id: "incomeId",
    name: "incomeName",
    value: "incomeValue",
    category: "incomeCategory",
    table: "incomeTable",
    total: "incomeTotal",
    footer: "incomeFooterTotal"
  },
  fixedExpenses: {
    list: "fixedExpenses",
    section: "fixed",
    empty: "Nenhuma despesa fixa cadastrada.",
    saved: "Despesa fixa salva.",
    deleted: "Despesa fixa excluída.",
    formTitle: "fixedFormTitle",
    newTitle: "Nova despesa fixa",
    editTitle: "Editar despesa fixa",
    id: "fixedId",
    name: "fixedName",
    value: "fixedValue",
    category: "fixedCategory",
    table: "fixedTable",
    total: "fixedTotal",
    footer: "fixedFooterTotal"
  },
  variableExpenses: {
    list: "variableExpenses",
    section: "variable",
    empty: "Nenhuma despesa variável cadastrada.",
    saved: "Despesa variável salva.",
    deleted: "Despesa variável excluída.",
    formTitle: "variableFormTitle",
    newTitle: "Nova despesa variável",
    editTitle: "Editar despesa variável",
    id: "variableId",
    name: "variableName",
    value: "variableValue",
    category: "variableCategory",
    table: "variableTable",
    total: "variableTotal",
    footer: "variableFooterTotal"
  }
};

const investmentTypes = {
  treasury: { label: "Tesouro Direto", color: "#d98a16" },
  fixed_income: { label: "Renda fixa", color: "#1466d8" },
  stocks: { label: "Ações", color: "#0f8f7f" }
};

const movementTypes = {
  contribution: "Aporte",
  withdrawal: "Resgate",
  purchase: "Compra",
  sale: "Venda"
};

// ADICIONE NOVOS SINTOMAS MENSTRUAIS AQUI.
// Use um identificador único em "value" e o texto que aparecerá na tela em "label".
const menstrualSymptoms = [
  { value: "back_pain", label: "Dor nas costas" },
  { value: "headache", label: "Dor de cabeça" },
  { value: "migraine", label: "Enxaqueca" },
  { value: "nausea", label: "Enjôo" },
  { value: "insomnia", label: "Insônia" },
  { value: "humordown", label: "Cansaço" },
  { value: "tummyache", label: "Cólicas" },
  { value: "diarrea", label: "Diarreia" },
  { value: "emotional", label: "Sensibilidade emocional" }
];

const taskStatuses = {
  todo: "A fazer",
  doing: "Fazendo",
  done: "Feito"
};

const packingCategories = {
  clothes: { label: "Roupas", icon: "👕" },
  personal: { label: "Cuidado pessoal", icon: "🪥" },
  electronics: { label: "Eletrônicos", icon: "💻" },
  other: { label: "Utilitários", icon: "🧳" }
};

const PACKING_ITEMS_PER_COLUMN = 13;

function defaultPackingItems() {
  return [
    //Roupas
    { id: uid(), text: "Meias", category: "clothes", packed: false },
    { id: uid(), text: "Camisetas", category: "clothes", packed: false },
    { id: uid(), text: "Calça jeans", category: "clothes", packed: false },
    { id: uid(), text: "Calça normal", category: "clothes", packed: false },
    { id: uid(), text: "Cuequinhas", category: "clothes", packed: false },
    { id: uid(), text: "Calcinha", category: "clothes", packed: false },
    { id: uid(), text: "Blusa de frio", category: "clothes", packed: false },
    { id: uid(), text: "Pijama", category: "clothes", packed: false },
    { id: uid(), text: "Tênis", category: "clothes", packed: false },
    { id: uid(), text: "Chinelo", category: "clothes", packed: false },
    { id: uid(), text: "Sutiã", category: "clothes", packed: false },
    { id: uid(), text: "Shortinho", category: "clothes", packed: false },
    { id: uid(), text: "Cinto", category: "clothes", packed: false },
    { id: uid(), text: "Boné", category: "personal", packed: false },

    //Higiene pessoal
    { id: uid(), text: "Escova de dentes", category: "personal", packed: false },
    { id: uid(), text: "Pasta de dente", category: "personal", packed: false },
    { id: uid(), text: "Remédios", category: "personal", packed: false },
    { id: uid(), text: "Desodorante", category: "personal", packed: false },
    { id: uid(), text: "Protetor solar de rosto", category: "personal", packed: false },
    { id: uid(), text: "Protetor solar de corpo", category: "personal", packed: false },
    { id: uid(), text: "Óculos de sol", category: "personal", packed: false },
    { id: uid(), text: "Shampoo", category: "personal", packed: false },
    { id: uid(), text: "Condicionador", category: "personal", packed: false },
    { id: uid(), text: "Sabonete", category: "personal", packed: false },
    { id: uid(), text: "Pente", category: "personal", packed: false },
    { id: uid(), text: "Finalizador de cabelo", category: "personal", packed: false },
    { id: uid(), text: "Biquíni", category: "personal", packed: false },
    { id: uid(), text: "Toalha de banho", category: "personal", packed: false },
    { id: uid(), text: "Absorventes", category: "personal", packed: false },
    { id: uid(), text: "Finalizador de cabelo", category: "personal", packed: false },
    { id: uid(), text: "Perfume", category: "personal", packed: false },
    { id: uid(), text: "Itens do aparelho", category: "personal", packed: false },
    { id: uid(), text: "Fio dental", category: "personal", packed: false },
    { id: uid(), text: "Hidratante", category: "personal", packed: false },

    //Eletrônicos
    { id: uid(), text: "Carregadores", category: "electronics", packed: false },
    { id: uid(), text: "Notebook", category: "electronics", packed: false },
    { id: uid(), text: "Kindle", category: "electronics", packed: false },
    { id: uid(), text: "Tablet", category: "personal", packed: false },
    { id: uid(), text: "Fone de ouvido", category: "personal", packed: false },

    //Utilitários
    { id: uid(), text: "Chaves", category: "other", packed: false },
    { id: uid(), text: "Documentos físicos", category: "other", packed: false },
    { id: uid(), text: "Cartões físicos", category: "other", packed: false },
    { id: uid(), text: "Carteirinha Plano de Saúde", category: "other", packed: false },

  ];
}

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function todayInput() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function validDateInput(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function loadJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function normalizeState(data) {
  const next = emptyState();
  next.incomes = Array.isArray(data?.incomes) ? data.incomes : [];
  next.fixedExpenses = normalizeExpenseList(data?.fixedExpenses);
  next.variableExpenses = normalizeExpenseList(data?.variableExpenses);
  next.supermarketExpenses = normalizeSupermarketList(data?.supermarketExpenses);
  next.supermarketItems = normalizeSupermarketItems(data?.supermarketItems);
  next.appointments = normalizeAppointmentList(data?.appointments);
  next.holidays = normalizeHolidayList(data?.holidays);
  next.menstrualRecords = normalizeMenstrualRecords(data?.menstrualRecords);
  next.tasks = normalizeTaskList(data?.tasks);
  next.house = data?.house || { person1: "", income1: 0, person2: "", income2: 0, total: 0 };
  next.houseExpenses = data?.houseExpenses || { rent: 0, condo: 0, gas: 0, energy: 0, internet: 0 };
  next.house.total = sumHouseExpenses(next.houseExpenses) || Number(next.house.total || 0);
  return next;
}

function normalizeAppointmentList(list) {
  return Array.isArray(list) ? list
    .filter(item => validDateInput(item?.date) && String(item?.name || "").trim())
    .map(item => ({
      id: String(item.id || uid()),
      name: String(item.name).trim().slice(0, 100),
      date: item.date,
      time: /^\d{2}:\d{2}$/.test(String(item.time || "")) ? item.time : "",
      note: String(item.note || "").trim().slice(0, 500)
    })) : [];
}

function normalizeSupermarketItems(list) {
  return Array.isArray(list) ? list
    .filter(item => String(item?.text || "").trim())
    .map(item => ({
      id: item.id || uid(),
      text: String(item.text).trim().slice(0, 120),
      checked: Boolean(item.checked)
    })) : [];
}

function normalizeHolidayList(list) {
  const holidays = Array.isArray(list) ? list
    .filter(item => validDateInput(item?.date) && ["national", "local"].includes(item?.type))
    .map(item => ({ date: item.date, type: item.type })) : [];
  return [...new Map(holidays.map(item => [item.date, item])).values()];
}

function normalizeMenstrualRecords(list) {
  const allowedSymptoms = menstrualSymptoms.map(symptom => symptom.value);
  const records = Array.isArray(list) ? list
    .filter(item => validDateInput(item?.date))
    .map(item => ({
      date: item.date,
      symptoms: Array.isArray(item.symptoms)
        ? [...new Set(item.symptoms.filter(symptom => allowedSymptoms.includes(symptom)))]
        : []
    })) : [];
  return [...new Map(records.map(item => [item.date, item])).values()];
}

function addDaysToDate(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizeTaskList(list) {
  return Array.isArray(list) ? list
    .filter(item => String(item?.title || "").trim())
    .map(item => {
      const createdAt = validDateInput(String(item.createdAt || "").slice(0, 10))
        ? String(item.createdAt).slice(0, 10)
        : todayInput();
      const deadlineDays = Number.isInteger(Number(item.deadlineDays)) && Number(item.deadlineDays) > 0
        ? Number(item.deadlineDays)
        : null;
      return {
        id: item.id || uid(),
        title: String(item.title).trim().slice(0, 120),
        description: String(item.description || "").trim().slice(0, 600),
        status: ["todo", "doing", "done"].includes(item.status) ? item.status : "todo",
        createdAt,
        deadlineDays,
        dueDate: deadlineDays ? addDaysToDate(String(createdAt).slice(0, 10), deadlineDays) : "",
        completedAt: item.status === "done" && validDateInput(String(item.completedAt || "").slice(0, 10))
          ? String(item.completedAt).slice(0, 10)
          : ""
      };
    }) : [];
}

function normalizeExpenseList(list) {
  return Array.isArray(list) ? list.map(item => ({ ...item, paid: Boolean(item.paid) })) : [];
}

function normalizeSupermarketList(list) {
  return Array.isArray(list) ? list.map(item => ({
    id: item.id || uid(),
    value: Number(item.value || 0),
    payment: item.payment === "cartao" ? "cartao" : "pix"
  })) : [];
}

function normalizeInvestmentState(data) {
  const assets = Array.isArray(data?.assets) ? data.assets.map(item => {
    const name = String(item.name || "Sem nome").trim().slice(0, 80);
    const type = item.type === "stocks"
      ? "stocks"
      : (item.type === "treasury" || name.toLocaleLowerCase("pt-BR").includes("tesouro") ? "treasury" : "fixed_income");
    return {
      id: String(item.id || uid()),
      name,
      type,
      institution: String(item.institution || "").trim().slice(0, 60),
      ...(type === "fixed_income" ? {
        maturityDate: validDateInput(item.maturityDate) ? item.maturityDate : "",
        cdiPercentage: item.cdiPercentage != null && item.cdiPercentage !== "" && Number.isFinite(Number(item.cdiPercentage)) && Number(item.cdiPercentage) >= 0
          ? Number(item.cdiPercentage) : null
      } : {}),
      ...(type === "treasury" ? {
        maturityDate: validDateInput(item.maturityDate) ? item.maturityDate : "",
        rate: String(item.rate || "").trim().slice(0, 60)
      } : {}),
      legacyBalance: Math.max(0, Number(item.currentValue || 0))
    };
  }) : [];
  const assetIds = new Set(assets.map(asset => asset.id));
  const movements = Array.isArray(data?.movements) ? data.movements
    .filter(item => assetIds.has(String(item.assetId || "")))
    .map(item => ({
      id: item.id || uid(),
      assetId: String(item.assetId || ""),
      date: validDateInput(item.date) ? item.date : todayInput(),
      type: item.type === "income" ? "contribution"
        : (item.type === "fee" ? "withdrawal" : (movementTypes[item.type] ? item.type : "contribution")),
      value: Math.max(0, Number(item.value || 0)),
      note: String(item.note || "").trim().slice(0, 100)
    })) : [];
  assets.forEach(asset => {
    if (movements.some(item => item.assetId === asset.id) || asset.legacyBalance <= 0) return;
    movements.push({
      id: uid(),
      assetId: asset.id,
      date: todayInput(),
      type: asset.type === "stocks" ? "purchase" : "contribution",
      value: asset.legacyBalance,
      note: "Saldo anterior migrado"
    });
  });
  return {
    assets: assets.map(({ legacyBalance, ...asset }) => asset),
    movements,
    cdiRates: Array.isArray(data?.cdiRates) ? data.cdiRates.filter(item => validDateInput(item.date) && Number.isFinite(item.value) && item.value >= 0) : [],
    cdiCoverageStart: validDateInput(data?.cdiCoverageStart) ? data.cdiCoverageStart : "",
    cdiCoverageEnd: validDateInput(data?.cdiCoverageEnd) ? data.cdiCoverageEnd : "",
    cdiLastSync: typeof data?.cdiLastSync === "string" ? data.cdiLastSync : ""
  };
}

function normalizeWorkState(data) {
  const salaries = Array.isArray(data?.salaries) ? data.salaries
    .map(item => {
      const receiptMonth = validMonthKey(item?.receiptMonth) ? item.receiptMonth : item?.month;
      if (!validMonthKey(receiptMonth) || !Number.isFinite(Number(item?.value))) return null;
      return {
        receiptMonth,
        competence: validMonthKey(item?.competence) ? item.competence : previousMonthKey(receiptMonth),
        paymentDate: validDateInput(item?.paymentDate) ? item.paymentDate : `${receiptMonth}-15`,
        value: Math.max(0, Number(item.value))
      };
    })
    .filter(Boolean) : [];
  const overtimeValue = Array.isArray(data?.overtimeHours)
    ? data.overtimeHours.reduce((sum, item) => {
      const hours = Number(item?.hours || 0);
      return sum + (Number.isFinite(hours) ? Math.max(0, hours) : 0);
    }, 0)
    : Number(data?.overtimeHours || 0);
  return {
    salaries: [...new Map(salaries.map(item => [item.receiptMonth, item])).values()],
    overtimeHours: Number.isFinite(overtimeValue) ? Math.max(0, overtimeValue) : 0,
    overtimeUpdatedAt: Number.isFinite(Date.parse(String(data?.overtimeUpdatedAt || "")))
      ? data.overtimeUpdatedAt
      : ""
  };
}

function normalizeTravelState(data) {
  const savedPackingItems = Array.isArray(data?.packingItems) ? data.packingItems
    .filter(item => String(item?.text || "").trim())
    .map(item => ({
      id: item.id || uid(),
      text: String(item.text).trim().slice(0, 120),
      category: packingCategories[item.category] ? item.category : "other",
      packed: Boolean(item.packed)
    })) : [];
  const availableSavedPackingItems = [...savedPackingItems];
  const usedPackingIds = new Set();
  const packingItems = defaultPackingItems().map(defaultItem => {
    const savedIndex = availableSavedPackingItems.findIndex(item =>
      item.category === defaultItem.category
      && item.text.toLocaleLowerCase("pt-BR") === defaultItem.text.toLocaleLowerCase("pt-BR")
    );
    const savedItem = savedIndex >= 0 ? availableSavedPackingItems.splice(savedIndex, 1)[0] : null;
    const savedId = savedItem?.id && !usedPackingIds.has(savedItem.id) ? savedItem.id : defaultItem.id;
    usedPackingIds.add(savedId);
    return { ...defaultItem, id: savedId, packed: Boolean(savedItem?.packed) };
  });
  return {
    name: String(data?.name || "").trim().slice(0, 100),
    destination: String(data?.destination || "").trim().slice(0, 160),
    travelDate: validDateInput(data?.travelDate) ? data.travelDate : "",
    packingSeeded: true,
    packingItems,
    itinerary: Array.isArray(data?.itinerary) ? data.itinerary
      .filter(item => String(item?.activity || "").trim())
      .map(item => ({
        id: item.id || uid(),
        activity: String(item.activity).trim().slice(0, 120),
        date: validDateInput(item.date) ? item.date : "",
        location: String(item.location || "").trim().slice(0, 160),
        notes: String(item.notes || "").trim().slice(0, 500)
      })) : []
  };
}

function validMonthKey(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ""));
}

function previousMonthKey(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function migrateLegacyData() {
  const legacy = loadJSON(STORAGE.legacyMonthly, null);
  if (!legacy?.transactions?.length) return emptyState();

  return legacy.transactions.reduce((acc, item) => {
    const mapped = {
      id: item.id || uid(),
      name: item.desc || "Sem nome",
      value: Number(item.value || 0),
      categoryId: item.categoryId || categories[0]?.id || "",
      paid: Boolean(item.paid)
    };

    if (item.kind === "income") acc.incomes.push(mapped);
    else if (item.recurrence === "recurring") acc.fixedExpenses.push(mapped);
    else acc.variableExpenses.push(mapped);

    return acc;
  }, emptyState());
}

function buildAppPayload() {
  return {
    version: 14,
    month: activeMonthKey || currentMonthKey(),
    monthlyState: state,
    categories,
    investments: investmentState,
    work: workState,
    travel: travelState,
    notes: notesState,
    lists: listsState,
    theme: document.body.classList.contains("dark") ? "dark" : "light"
  };
}

function legacyLocalPayload() {
  categories = loadJSON(STORAGE.categories, defaultCategories);
  if (!categories.length) categories = defaultCategories.map(category => ({ ...category }));
  const savedMonth = localStorage.getItem(STORAGE.month) || currentMonthKey();
  const saved = loadJSON(STORAGE.monthly, null);
  const monthlyState = saved ? normalizeState(saved) : migrateLegacyData();
  return {
    version: 14,
    month: savedMonth,
    monthlyState,
    categories,
    investments: normalizeInvestmentState(loadJSON(STORAGE.investments, null)),
    work: normalizeWorkState(null),
    travel: normalizeTravelState(null),
    theme: localStorage.getItem(STORAGE.theme) === "dark" ? "dark" : "light"
  };
}

function applyAppPayload(payload) {
  const investmentPayloadMigrated = Number(payload?.version || 0) < 14;
  activeMonthKey = String(payload?.month || currentMonthKey());
  state = normalizeState(payload?.monthlyState);
  categories = Array.isArray(payload?.categories) && payload.categories.length
    ? payload.categories
    : defaultCategories.map(category => ({ ...category }));
  investmentState = normalizeInvestmentState(payload?.investments);
  const workPayloadMigrated = Array.isArray(payload?.work?.salaries)
    && payload.work.salaries.some(item => validMonthKey(item?.month) && !validMonthKey(item?.receiptMonth));
  const overtimePayloadMigrated = Array.isArray(payload?.work?.overtimeHours);
  workState = normalizeWorkState(payload?.work);
  travelState = normalizeTravelState(payload?.travel);
  notesState = normalizeNotes(payload?.notes);
  listsState = normalizeLists(payload?.lists);
  resetNoteForm();
  const savedPackingCatalog = Array.isArray(payload?.travel?.packingItems)
    ? payload.travel.packingItems.map(item => `${item?.category || "other"}\u0000${String(item?.text || "").trim().toLocaleLowerCase("pt-BR")}`)
    : [];
  const currentPackingCatalog = travelState.packingItems
    .map(item => `${item.category}\u0000${item.text.toLocaleLowerCase("pt-BR")}`);
  const savedPackingIds = Array.isArray(payload?.travel?.packingItems)
    ? payload.travel.packingItems.map(item => item?.id).filter(Boolean)
    : [];
  const travelPackingMigrated = !payload?.travel?.packingSeeded
    || savedPackingCatalog.length !== currentPackingCatalog.length
    || currentPackingCatalog.some(key => !savedPackingCatalog.includes(key))
    || savedPackingIds.length !== savedPackingCatalog.length
    || new Set(savedPackingIds).size !== savedPackingIds.length;
  const overtimeDateImported = workState.overtimeHours > 0 && !workState.overtimeUpdatedAt;
  if (overtimeDateImported) workState.overtimeUpdatedAt = new Date().toISOString();
  const legacyOvertimeHours = Number(payload?.monthlyState?.overtimeHours || 0);
  const overtimeImported = legacyOvertimeHours > 0 && workState.overtimeHours === 0;
  if (overtimeImported) {
    workState.overtimeHours = legacyOvertimeHours;
    workState.overtimeUpdatedAt = new Date().toISOString();
  }
  const salaryImported = importSalaryFromEntries(activeMonthKey);

  document.body.classList.toggle("dark", payload?.theme === "dark");
  return salaryImported || workPayloadMigrated || overtimePayloadMigrated || overtimeDateImported || overtimeImported || travelPackingMigrated || investmentPayloadMigrated;
}

function userCacheKey() {
  return currentUser ? `${STORAGE.remoteCachePrefix}${currentUser.id}` : "";
}

function loadUserCache() {
  const key = userCacheKey();
  if (!key) return null;
  const saved = loadJSON(key, null);
  if (!saved) return null;
  return saved.payload ? saved : { payload: saved, pending: false, savedAt: "" };
}

function saveUserCache(payload = buildAppPayload(), pending = true) {
  const key = userCacheKey();
  if (!key) return;
  localStorage.setItem(key, JSON.stringify({ payload, pending, savedAt: new Date().toISOString() }));
}

function setCloudStatus(message, type = "pending") {
  $("cloudSyncStatus").textContent = message;
  $("cloudSyncStatus").classList.toggle("synced", type === "synced");
  $("cloudSyncStatus").classList.toggle("error", type === "error");
}

function scheduleCloudSave() {
  if (!remoteReady || !currentUser || !supabaseClient || isHydratingRemote) return;
  clearTimeout(cloudSaveTimer);
  setCloudStatus("Alterações pendentes...");
  cloudSaveTimer = setTimeout(() => saveRemoteNow(), 650);
}

async function saveRemoteNow() {
  if (!currentUser || !supabaseClient) return false;
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = null;
  const payload = buildAppPayload();
  saveUserCache(payload, true);
  setCloudStatus("Sincronizando...");

  try {
    const { error } = await supabaseClient
      .from("finance_app_state")
      .upsert({ user_id: currentUser.id, payload, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
  } catch (error) {
    console.error(error);
    setCloudStatus("Não sincronizado", "error");
    return false;
  }
  saveUserCache(payload, false);
  setCloudStatus("Salvo na nuvem", "synced");
  return true;
}

function saveAll() {
  if (isHydratingRemote) return;
  saveUserCache(buildAppPayload(), true);
  scheduleCloudSave();
}

function clearLegacyAppStorage() {
  [STORAGE.month, STORAGE.monthly, STORAGE.legacyMonthly, STORAGE.categories, STORAGE.investments]
    .forEach(key => localStorage.removeItem(key));
}

async function loadAuthenticatedData() {
  setCloudStatus("Carregando da nuvem...");
  const { data, error } = await supabaseClient
    .from("finance_app_state")
    .select("payload, updated_at")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  isHydratingRemote = true;
  let importedLegacy = false;
  let uploadPendingCache = false;
  let payloadAdjusted = false;
  const cached = loadUserCache();

  if (error) {
    console.error(error);
    payloadAdjusted = applyAppPayload(cached?.payload || legacyLocalPayload());
    setCloudStatus("Modo local · tente sincronizar", "error");
  } else if (data?.payload) {
    if (cached?.pending) {
      payloadAdjusted = applyAppPayload(cached.payload);
      uploadPendingCache = true;
      setCloudStatus("Enviando alterações pendentes...");
    } else {
      payloadAdjusted = applyAppPayload(data.payload);
      saveUserCache(data.payload, false);
      setCloudStatus("Salvo na nuvem", "synced");
    }
  } else {
    payloadAdjusted = applyAppPayload(cached?.payload || legacyLocalPayload());
    importedLegacy = true;
  }

  remoteReady = true;
  renderAll();
  isHydratingRemote = false;

  if (!error && (importedLegacy || uploadPendingCache || payloadAdjusted)) {
    const saved = await saveRemoteNow();
    if (saved && importedLegacy) {
      clearLegacyAppStorage();
      toast("Dados deste navegador migrados para o Supabase.");
    }
  }
}

function setAuthMessage(message, type = "") {
  $("authMessage").textContent = message;
  $("authMessage").className = `auth-message ${type}`.trim();
}

function setAuthBusy(isBusy) {
  $("signInButton").disabled = isBusy;
  $("signUpButton").disabled = isBusy;
  $("authEmail").disabled = isBusy;
  $("authPassword").disabled = isBusy;
}

async function startAuthenticatedApp(user) {
  currentUser = user;
  remoteReady = false;
  $("userEmail").textContent = user.email || "Usuário autenticado";
  $("userSession").hidden = false;
  setAuthMessage("Carregando seus dados...");
  await loadAuthenticatedData();
  $("authScreen").classList.remove("active");
  setAuthMessage("");
}

async function signIn(event) {
  event.preventDefault();
  setAuthBusy(true);
  setAuthMessage("Entrando...");
  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email: $("authEmail").value.trim(),
    password: $("authPassword").value
  });
  setAuthBusy(false);
  if (error) {
    setAuthMessage(authErrorMessage(error), "error");
    return;
  }
  await startAuthenticatedApp(data.user);
}

async function signUp() {
  if (!$("authForm").reportValidity()) return;
  setAuthBusy(true);
  setAuthMessage("Criando sua conta...");
  const { data, error } = await supabaseClient.auth.signUp({
    email: $("authEmail").value.trim(),
    password: $("authPassword").value
  });
  setAuthBusy(false);
  if (error) {
    setAuthMessage(authErrorMessage(error), "error");
    return;
  }
  if (data.session && data.user) {
    await startAuthenticatedApp(data.user);
  } else {
    setAuthMessage("Conta criada. Confirme o e-mail recebido e depois entre com sua senha.", "success");
  }
}

function authErrorMessage(error) {
  const message = String(error?.message || "").toLowerCase();
  if (message.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (message.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar.";
  if (message.includes("user already registered")) return "Este e-mail já possui uma conta.";
  if (message.includes("password")) return "A senha deve ter pelo menos 6 caracteres.";
  return "Não foi possível concluir o acesso. Tente novamente.";
}

async function signOut() {
  await saveRemoteNow();
  await supabaseClient.auth.signOut();
  currentUser = null;
  remoteReady = false;
  state = emptyState();
  categories = [];
  notesState = [];
  resetNoteForm();
  renderNotes();
  listsState = [];
  openListIds.clear();
  listDrafts.clear();
  $("listForm").reset();
  renderLists();
  investmentState = normalizeInvestmentState(null);
  $("userSession").hidden = true;
  $("authPassword").value = "";
  $("authScreen").classList.add("active");
  setAuthMessage("Você saiu da sua conta.", "success");
}

function bindAuthEvents() {
  $("authForm").addEventListener("submit", signIn);
  $("signUpButton").addEventListener("click", signUp);
  $("signOutButton").addEventListener("click", signOut);
  $("retryCloudSync").addEventListener("click", saveRemoteNow);
  window.addEventListener("online", () => saveRemoteNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && cloudSaveTimer) saveRemoteNow();
  });
}

async function init() {
  activeMonthKey = currentMonthKey();
  $("currentMonthLabel").textContent = monthName();
  $("investmentInitialDate").value = todayInput();
  $("movementDate").value = todayInput();
  $("movementMonthFilter").value = currentMonthKey();
  if (localStorage.getItem(STORAGE.theme) === "dark") document.body.classList.add("dark");

  renderMenstrualSymptomOptions();
  bindEvents();
  bindAuthEvents();
  initEmojiPicker();

  const config = window.SUPABASE_CONFIG;
  if (!window.supabase?.createClient || !config?.url || !config?.publishableKey) {
    setAuthMessage("A configuração do Supabase não foi carregada.", "error");
    setAuthBusy(true);
    return;
  }

  supabaseClient = window.supabase.createClient(config.url, config.publishableKey);
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    setAuthMessage("Não foi possível verificar sua sessão.", "error");
    return;
  }
  if (data.session?.user) await startAuthenticatedApp(data.session.user);
  else setAuthMessage("Entre ou crie uma conta para continuar.");
}

// ── NOVO: inicializa o emoji-picker-element ──────────────────────────────────
function initEmojiPicker() {
  const container = $("emojiPickerContainer");
  const trigger = $("emojiTrigger");
  const input = $("categoryIcon");

  // Cria o web component fornecido pela biblioteca emoji-picker-element
  const picker = document.createElement("emoji-picker");
  container.appendChild(picker);

  // Abre/fecha o picker ao clicar no botão de emoji
  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    container.hidden = !container.hidden;
  });

  // Quando o usuário escolhe um emoji, atualiza o input hidden e o botão visual
  picker.addEventListener("emoji-click", (event) => {
    const emoji = event.detail.unicode;
    input.value = emoji;
    trigger.textContent = emoji;
    container.hidden = true;
  });

  // Fecha o picker ao clicar fora dele
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".emoji-picker-wrap")) {
      container.hidden = true;
    }
  });
}
// ────────────────────────────────────────────────────────────────────────────

function bindEvents() {
  $("nav").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-section]");
    if (!button) return;
    openSection(button.dataset.section);
  });

  $("mobileMenu").addEventListener("click", () => $("sidebar").classList.add("open"));
  document.addEventListener("click", (event) => {
    if (innerWidth <= 760 && !event.target.closest(".sidebar") && !event.target.closest("#mobileMenu")) {
      $("sidebar").classList.remove("open");
    }
  });

  $("themeToggle").addEventListener("click", toggleTheme);
  $("openHouseSplit").addEventListener("click", openHouseSplit);
  $("closeHouseSplit").addEventListener("click", closeHouseSplit);
  $("openHouseExpenses").addEventListener("click", openHouseExpenses);
  $("closeHouseExpenses").addEventListener("click", closeHouseExpenses);

  $("incomeForm").addEventListener("submit", (event) => saveItem(event, "incomes"));
  $("fixedForm").addEventListener("submit", (event) => saveItem(event, "fixedExpenses"));
  $("variableForm").addEventListener("submit", (event) => saveItem(event, "variableExpenses"));
  $("supermarketForm").addEventListener("submit", saveSupermarketExpense);
  $("supermarketChecklistForm").addEventListener("submit", saveSupermarketItem);
  $("supermarketChecklist").addEventListener("change", toggleSupermarketItem);
  $("supermarketChecklist").addEventListener("click", handleSupermarketChecklistClick);
  $("calendarForm").addEventListener("submit", saveAppointment);
  ["nationalHoliday", "localHoliday"].forEach(id => {
    $(id).addEventListener("change", changeHolidayType);
  });
  $("menstruationDay").addEventListener("change", changeMenstruationDay);
  $("menstrualSymptomOptions").addEventListener("change", (event) => {
    if (event.target.matches("input[data-menstrual-symptom]")) changeMenstrualSymptoms();
  });
  $("calendarGrid").addEventListener("click", (event) => {
    const day = event.target.closest("button[data-date]");
    if (day) openAppointmentModal(day.dataset.date);
  });
  $("dayAppointments").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-appointment-id]");
    if (button) deleteAppointment(button.dataset.appointmentId, button.dataset.date);
  });
  $("closeCalendarModal").addEventListener("click", closeAppointmentModal);
  $("calendarModal").addEventListener("click", (event) => {
    if (event.target === $("calendarModal")) closeAppointmentModal();
  });
  $("taskForm").addEventListener("submit", saveTask);
  $("noteForm").addEventListener("submit", saveNote);
  $("newNote").addEventListener("click", () => changeNoteEditor());
  $("cancelNote").addEventListener("click", () => changeNoteEditor());
  $("notesList").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-note-edit]");
    const remove = event.target.closest("[data-note-delete]");
    if (edit) changeNoteEditor(edit.dataset.noteEdit);
    if (remove) deleteNote(remove.dataset.noteDelete);
  });
  $("listForm").addEventListener("submit", saveList);
  $("savedLists").addEventListener("submit", addListItem);
  $("savedLists").addEventListener("input", (event) => {
    const form = event.target.closest("[data-list-add]");
    if (form) listDrafts.set(form.dataset.listAdd, event.target.value);
  });
  $("savedLists").addEventListener("click", (event) => {
    const item = event.target.closest("[data-list-item-delete]");
    const list = event.target.closest("[data-list-delete]");
    if (item) deleteListItem(item.dataset.listId, item.dataset.listItemDelete);
    if (list) deleteList(list.dataset.listDelete);
  });
  // "toggle" não propaga; por isso é ouvido na fase de captura.
  $("savedLists").addEventListener("toggle", (event) => {
    const id = event.target.dataset.savedList;
    if (event.target.open) openListIds.add(id);
    else openListIds.delete(id);
  }, true);
  $("clearTaskForm").addEventListener("click", resetTaskForm);
  $("taskBoard").addEventListener("click", handleTaskBoardClick);
  $("taskBoard").addEventListener("change", changeTaskStatus);
  $("travelName").addEventListener("input", () => {
    travelState.name = $("travelName").value.slice(0, 100);
    saveAll();
  });
  $("travelDestination").addEventListener("input", () => {
    travelState.destination = $("travelDestination").value.slice(0, 160);
    saveAll();
  });
  $("travelDate").addEventListener("change", () => {
    travelState.travelDate = validDateInput($("travelDate").value) ? $("travelDate").value : "";
    saveAll();
  });
  $("packingList").addEventListener("change", togglePackingItem);
  $("itineraryForm").addEventListener("submit", saveItineraryItem);
  $("clearItineraryForm").addEventListener("click", resetItineraryForm);
  $("itineraryTable").addEventListener("click", handleItineraryClick);
  $("exportTravelPdf").addEventListener("click", () => {
    confirmAction(
      "Exportar e concluir viagem",
      "O PDF será exportado e, após a geração do arquivo, o nome da viagem, a checklist e o itinerário serão apagados.",
      exportTravelPDF
    );
  });
  $("investmentForm").addEventListener("submit", saveInvestment);
  $("movementForm").addEventListener("submit", saveInvestmentMovement);
  $("investmentTypeGrid").addEventListener("submit", handleInvestmentGridSubmit);
  $("investmentTypeGrid").addEventListener("click", handleInvestmentGridClick);
  $("updateFixedIncomeCdi").addEventListener("click", () => syncFixedIncomeCdi(true));

  $("clearIncomeForm").addEventListener("click", () => resetForm("incomes"));
  $("clearFixedForm").addEventListener("click", () => resetForm("fixedExpenses"));
  $("clearVariableForm").addEventListener("click", () => resetForm("variableExpenses"));
  $("clearSupermarketForm").addEventListener("click", resetSupermarketForm);
  $("clearInvestmentForm").addEventListener("click", resetInvestmentForm);
  $("clearMovementForm").addEventListener("click", resetMovementForm);
  $("movementMonthFilter").addEventListener("input", renderMovementHistory);
  $("movementAssetFilter").addEventListener("change", renderMovementHistory);
  $("clearMovementFilters").addEventListener("click", clearMovementFilters);
  $("exportInvestments").addEventListener("click", exportInvestmentBackup);
  $("importInvestments").addEventListener("click", () => $("investmentBackupFile").click());
  $("investmentBackupFile").addEventListener("change", importInvestmentBackup);
  $("workYearFilter").addEventListener("change", renderWork);
  $("workSalaryTable").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-work-salary]");
    if (button) openWorkSalaryEdit(button.dataset.workSalary);
  });
  $("workSalaryForm").addEventListener("submit", saveWorkSalaryAdjustment);
  $("cancelWorkSalaryEdit").addEventListener("click", closeWorkSalaryEdit);
  $("workOvertimeForm").addEventListener("submit", saveWorkOvertime);

  $("categoryForm").addEventListener("submit", saveCategory);
  $("clearCategoryForm").addEventListener("click", resetCategoryForm);
  $("houseForm").addEventListener("submit", saveHouse);
  ["housePerson1", "houseIncome1", "housePerson2", "houseIncome2", "houseTotal"].forEach(id => {
    $(id).addEventListener("input", renderHousePreview);
  });
  $("houseExpensesForm").addEventListener("submit", saveHouseExpenses);
  houseExpenseInputIds().forEach(id => {
    $(id).addEventListener("input", renderHouseExpensesPreview);
  });

  $("closeMonth").addEventListener("click", () => {
    confirmAction(
      "Encerrar mês",
      "O PDF será gerado e os dados mensais — entradas, despesas, calendário, tarefas e rateio — serão apagados. Salários históricos, categorias, investimentos e movimentações permanecerão salvos.",
      closeMonth
    );
  });

  $("modalCancel").addEventListener("click", closeModal);
  $("modalConfirm").addEventListener("click", () => {
    const action = pendingConfirm;
    closeModal();
    if (action) action();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("calendarModal").classList.contains("active")) closeAppointmentModal();
  });
}

function openSection(id) {
  document.querySelectorAll(".section").forEach(section => section.classList.toggle("active", section.id === id));
  document.querySelectorAll(".nav button").forEach(button => button.classList.toggle("active", button.dataset.section === id));
  const label = document.querySelector(`.nav button[data-section="${id}"]`).textContent.replace(/^[^\wÀ-ú]+/, "").trim();
  $("pageTitle").textContent = label;
  $("sidebar").classList.remove("open");
  if (id === "dashboard") renderCharts();
  if (id === "calendar") renderCalendar();
  if (id === "tasks") renderTasks();
  if (id === "notes") renderNotes();
  if (id === "lists") renderLists();
  if (id === "travel") renderTravel();
  if (id === "work") renderWork();
}

function totals() {
  const income = sumList(state.incomes);
  const fixed = sumList(state.fixedExpenses);
  const variable = sumList(state.variableExpenses);
  const expense = fixed + variable;
  return { income, fixed, variable, expense, balance: income - expense };
}

function sumList(list) {
  return list.reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function categoryById(id) {
  return categories.find(category => category.id === id) || { id: "", name: "Sem categoria", icon: "🏷️", color: "#63717d" };
}

function expenseItems() {
  return [...state.fixedExpenses, ...state.variableExpenses];
}

function dashboardHouseExpensesTotal() {
  const houseCategoryIds = new Set(categories
    .filter(category => category.name.trim().toLocaleLowerCase("pt-BR") === "moradia")
    .map(category => category.id));
  return sumList(expenseItems().filter(item => houseCategoryIds.has(item.categoryId)));
}

function expensesByCategory() {
  return categories
    .map(category => {
      const spent = expenseItems()
        .filter(item => item.categoryId === category.id)
        .reduce((sum, item) => sum + Number(item.value || 0), 0);
      return { ...category, spent };
    })
    .filter(item => item.spent > 0);
}

function renderAll() {
  $("currentMonthLabel").textContent = monthName();
  renderNotes();
  renderLists();
  renderSelects();
  renderDashboard();
  renderList("incomes");
  renderList("fixedExpenses");
  renderList("variableExpenses");
  renderSupermarketExpenses();
  renderCalendar();
  renderTasks();
  renderTravel();
  renderWork();
  renderCategories();
  renderHouseExpenses();
  renderHouse();
  renderInvestments();
  renderCharts();
  saveAll();
}

function calendarDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function currentMonthBounds() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return {
    min: calendarDate(now.getFullYear(), now.getMonth(), 1),
    max: calendarDate(now.getFullYear(), now.getMonth(), lastDay)
  };
}

function appointmentsForDate(date) {
  return state.appointments
    .filter(item => item.date === date)
    .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99") || a.name.localeCompare(b.name, "pt-BR"));
}

function holidayForDate(date) {
  return state.holidays.find(item => item.date === date);
}

function menstrualRecordForDate(date) {
  return state.menstrualRecords.find(item => item.date === date);
}

function renderCalendar() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthKey = currentMonthKey();
  const monthAppointments = state.appointments.filter(item => item.date.startsWith(monthKey));

  $("calendarMonthTitle").textContent = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(now);
  $("calendarAppointmentCount").textContent = monthAppointments.length
    ? `${monthAppointments.length} compromisso${monthAppointments.length === 1 ? "" : "s"} neste mês.`
    : "Nenhum compromisso cadastrado.";

  const cells = Array.from({ length: firstWeekday }, () => '<div class="calendar-day empty" aria-hidden="true"></div>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = calendarDate(year, month, day);
    const appointments = appointmentsForDate(date);
    const holiday = holidayForDate(date);
    const menstrualRecord = menstrualRecordForDate(date);
    const holidayClass = holiday ? ` holiday-${holiday.type}` : "";
    const holidayLabel = holiday?.type === "national" ? "Feriado nacional" : holiday?.type === "local" ? "Feriado local" : "";
    const preview = appointments.slice(0, 3).map(item => `
      <span class="calendar-event"><b>${item.time || "•"}</b> ${escapeHTML(item.name)}</span>
    `).join("");
    const extra = appointments.length > 3 ? `<span class="calendar-more">+${appointments.length - 3} compromisso(s)</span>` : "";
    cells.push(`
      <button class="calendar-day${date === todayInput() ? " today" : ""}${date < todayInput() ? " past" : ""}${appointments.length ? " has-events" : ""}${holidayClass}" type="button" data-date="${date}" aria-label="Dia ${day}, ${appointments.length} compromisso(s)${holidayLabel ? `, ${holidayLabel}` : ""}${menstrualRecord ? ", menstruação registrada" : ""}">
        <span class="calendar-day-number">${day}</span>
        ${holidayLabel ? `<span class="calendar-holiday-label">${holidayLabel}</span>` : ""}
        ${menstrualRecord ? '<span class="calendar-menstruation-label">● Menstruação</span>' : ""}
        <span class="calendar-events">${preview}${extra}</span>
      </button>
    `);
  }
  $("calendarGrid").innerHTML = cells.join("");
}

function openAppointmentModal(date) {
  const bounds = currentMonthBounds();
  $("calendarForm").reset();
  $("appointmentDate").min = bounds.min;
  $("appointmentDate").max = bounds.max;
  $("appointmentDate").value = date;
  renderHolidayFlags(date);
  renderMenstrualFlags(date);
  updateCalendarModalTitle(date);
  renderDayAppointments(date);
  $("calendarModal").classList.add("active");
  requestAnimationFrame(() => $("appointmentName").focus());
}

function renderHolidayFlags(date) {
  const holiday = holidayForDate(date);
  $("nationalHoliday").checked = holiday?.type === "national";
  $("localHoliday").checked = holiday?.type === "local";
}

function changeHolidayType(event) {
  const date = $("appointmentDate").value;
  if (!validDateInput(date)) return;

  const changedType = event.target.id === "nationalHoliday" ? "national" : "local";
  if (event.target.checked) {
    $(changedType === "national" ? "localHoliday" : "nationalHoliday").checked = false;
  }

  state.holidays = state.holidays.filter(item => item.date !== date);
  if (event.target.checked) state.holidays.push({ date, type: changedType });

  renderCalendar();
  saveAll();
  toast(event.target.checked ? "Feriado marcado." : "Marcação de feriado removida.");
}

function renderMenstrualFlags(date) {
  const record = menstrualRecordForDate(date);
  const isMenstruationDay = Boolean(record);
  $("menstruationDay").checked = isMenstruationDay;
  document.querySelectorAll("input[data-menstrual-symptom]").forEach(input => {
    input.checked = record?.symptoms.includes(input.dataset.menstrualSymptom) || false;
    input.disabled = !isMenstruationDay;
  });
}

function renderMenstrualSymptomOptions() {
  $("menstrualSymptomOptions").innerHTML = menstrualSymptoms.map(symptom => `
    <label>
      <input type="checkbox" data-menstrual-symptom="${escapeHTML(symptom.value)}" disabled />
      ${escapeHTML(symptom.label)}
    </label>
  `).join("");
}

function changeMenstruationDay(event) {
  const date = $("appointmentDate").value;
  if (!validDateInput(date)) return;

  state.menstrualRecords = state.menstrualRecords.filter(item => item.date !== date);
  if (event.target.checked) state.menstrualRecords.push({ date, symptoms: [] });

  renderMenstrualFlags(date);
  renderCalendar();
  saveAll();
  toast(event.target.checked ? "Dia de menstruação registrado." : "Registro de menstruação removido.");
}

function changeMenstrualSymptoms() {
  const date = $("appointmentDate").value;
  const record = menstrualRecordForDate(date);
  if (!record) return;

  record.symptoms = [...document.querySelectorAll("input[data-menstrual-symptom]:checked")]
    .map(input => input.dataset.menstrualSymptom);
  saveAll();
  toast("Sintomas atualizados.");
}

function closeAppointmentModal() {
  $("calendarModal").classList.remove("active");
  $("calendarForm").reset();
}

function updateCalendarModalTitle(date) {
  const [year, month, day] = date.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long" })
    .format(new Date(year, month - 1, day));
  $("calendarModalTitle").textContent = `Detalhes do dia · ${label}`;
}

function saveAppointment(event) {
  event.preventDefault();
  const name = $("appointmentName").value.trim();
  const date = $("appointmentDate").value;
  if (!name || !validDateInput(date)) return;
  if (date < todayInput()) {
    toast("Não é possível adicionar compromissos em uma data que já passou.", "error");
    return;
  }
  if (!date.startsWith(currentMonthKey())) {
    toast("Selecione uma data do mês vigente.", "error");
    return;
  }

  state.appointments.push({
    id: uid(),
    name,
    date,
    time: $("appointmentTime").value,
    note: $("appointmentNote").value.trim()
  });
  renderCalendar();
  saveAll();
  closeAppointmentModal();
  toast("Compromisso salvo.");
}

function renderDayAppointments(date) {
  const appointments = appointmentsForDate(date);
  $("dayAppointments").innerHTML = appointments.length ? appointments.map(item => `
    <article class="day-appointment">
      <div>
        <strong>${item.time ? `${item.time} · ` : ""}${escapeHTML(item.name)}</strong>
        ${item.note ? `<p>${escapeHTML(item.note)}</p>` : ""}
      </div>
      <button class="btn danger small" type="button" data-appointment-id="${escapeHTML(item.id)}" data-date="${date}">Excluir</button>
    </article>
  `).join("") : '<p class="muted empty-appointments">Nenhum compromisso neste dia.</p>';
}

function deleteAppointment(id, date) {
  const appointment = state.appointments.find(item => item.id === id);
  if (!appointment) return;
  confirmAction("Excluir compromisso", `Deseja excluir “${appointment.name}”?`, () => {
    state.appointments = state.appointments.filter(item => item.id !== id);
    renderCalendar();
    renderDayAppointments(date);
    saveAll();
    toast("Compromisso excluído.");
  });
}

function normalizeNotes(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(item => item && typeof item === "object").map(item => ({
    id: String(item.id || uid()),
    title: String(item.title || "").slice(0, 120),
    body: String(item.body || "").slice(0, 20000),
    updatedAt: Number.isFinite(Date.parse(item.updatedAt)) ? new Date(item.updatedAt).toISOString() : ""
  })).filter(item => item.title.trim() || item.body.trim());
}

function resetNoteForm() {
  $("noteForm").reset();
  $("noteId").value = "";
  $("noteFormTitle").textContent = "Nova anotação";
  $("noteFeedback").textContent = "Clique em Salvar anotação para guardar suas alterações.";
}

function changeNoteEditor(id = "") {
  const previous = notesState.find(item => item.id === $("noteId").value);
  const dirty = $("noteTitle").value !== (previous?.title || "") || $("noteBody").value !== (previous?.body || "");
  const open = () => {
    resetNoteForm();
    const note = notesState.find(item => item.id === id);
    if (note) {
      $("noteId").value = note.id;
      $("noteTitle").value = note.title;
      $("noteBody").value = note.body;
      $("noteFormTitle").textContent = "Editar anotação";
    }
    $("noteTitle").focus();
  };
  if (dirty) confirmAction("Descartar alterações?", "As alterações que ainda não foram salvas serão perdidas.", open);
  else open();
}

function saveNote(event) {
  event.preventDefault();
  const title = $("noteTitle").value.trim().slice(0, 120);
  const body = $("noteBody").value.slice(0, 20000);
  if (!title && !body.trim()) {
    $("noteFeedback").textContent = "Escreva um título ou um texto antes de salvar.";
    $("noteBody").focus();
    return;
  }
  const id = $("noteId").value || uid();
  const note = { id, title, body, updatedAt: new Date().toISOString() };
  const index = notesState.findIndex(item => item.id === id);
  if (index >= 0) notesState[index] = note;
  else notesState.push(note);
  saveAll();
  $("noteId").value = id;
  $("noteTitle").value = title;
  $("noteFormTitle").textContent = "Editar anotação";
  $("noteFeedback").textContent = "Anotação salva.";
  renderNotes();
}

function deleteNote(id) {
  const note = notesState.find(item => item.id === id);
  if (!note) return;
  confirmAction("Excluir anotação", `Deseja excluir “${note.title || "Sem título"}”? Esta ação não pode ser desfeita.`, () => {
    notesState = notesState.filter(item => item.id !== id);
    if ($("noteId").value === id) resetNoteForm();
    saveAll();
    renderNotes();
    toast("Anotação excluída.");
  });
}

function renderNotes() {
  $("noteCount").textContent = `${notesState.length} ${notesState.length === 1 ? "anotação" : "anotações"}`;
  $("notesList").innerHTML = [...notesState].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(note => `
    <article class="note-card">
      <h4>${escapeHTML(note.title || "Sem título")}</h4>
      <p class="note-preview">${escapeHTML(note.body)}</p>
      <small class="muted">${note.updatedAt ? `Editada em ${new Date(note.updatedAt).toLocaleString("pt-BR")}` : ""}</small>
      <div class="actions">
        <button class="btn secondary small" type="button" data-note-edit="${escapeHTML(note.id)}">Abrir / editar</button>
        <button class="btn danger small" type="button" data-note-delete="${escapeHTML(note.id)}">Excluir</button>
      </div>
    </article>`).join("") || '<p class="notes-empty">Nenhuma anotação ainda. Escreva sua primeira nota e clique em Salvar anotação.</p>';
}

function normalizeLists(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(entry => entry && typeof entry === "object").map(entry => ({
    id: String(entry.id || uid()),
    name: String(entry.name || "").trim().slice(0, 120) || "Sem nome",
    items: (Array.isArray(entry.items) ? entry.items : [])
      .filter(item => item && typeof item === "object")
      .map(item => ({ id: String(item.id || uid()), text: String(item.text || "").trim().slice(0, 500) }))
      .filter(item => item.text)
  }));
}

function saveList(event) {
  event.preventDefault();
  const name = $("listName").value.trim().slice(0, 120);
  if (!name) {
    $("listFeedback").textContent = "Escreva o nome da lista antes de salvar.";
    $("listName").focus();
    return;
  }
  const items = $("listItems").value.split(/\r?\n/)
    .map(text => text.trim().slice(0, 500))
    .filter(Boolean)
    .map(text => ({ id: uid(), text }));
  listsState.unshift({ id: uid(), name, items });
  saveAll();
  $("listForm").reset();
  $("listFeedback").textContent = `Lista “${name}” salva.`;
  renderLists();
}

function addListItem(event) {
  event.preventDefault();
  const id = event.target.dataset.listAdd;
  const list = listsState.find(entry => entry.id === id);
  const text = String(listDrafts.get(id) || "").trim().slice(0, 500);
  if (!list || !text) return;
  list.items.push({ id: uid(), text });
  listDrafts.delete(id);
  saveAll();
  renderLists();
  $(`listAdd-${id}`)?.focus();
}

function deleteListItem(listId, itemId) {
  const list = listsState.find(entry => entry.id === listId);
  if (!list) return;
  list.items = list.items.filter(item => item.id !== itemId);
  saveAll();
  renderLists();
  $(`listSummary-${listId}`)?.focus();
}

function deleteList(id) {
  const list = listsState.find(entry => entry.id === id);
  if (!list) return;
  confirmAction("Excluir lista", `Deseja excluir “${list.name}” e todos os seus itens? Esta ação não pode ser desfeita.`, () => {
    listsState = listsState.filter(entry => entry.id !== id);
    openListIds.delete(id);
    listDrafts.delete(id);
    saveAll();
    renderLists();
    toast("Lista excluída.");
  });
}

function renderLists() {
  $("listCount").textContent = `${listsState.length} ${listsState.length === 1 ? "lista" : "listas"}`;
  $("savedLists").innerHTML = listsState.map(list => {
    const id = escapeHTML(list.id);
    return `
    <details class="saved-list" data-saved-list="${id}"${openListIds.has(list.id) ? " open" : ""}>
      <summary id="listSummary-${id}">
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
        <span class="saved-list-name">${escapeHTML(list.name)}</span>
        <span class="muted">${list.items.length} ${list.items.length === 1 ? "item" : "itens"}</span>
      </summary>
      <div class="saved-list-body">
        ${list.items.length ? `<ul>${list.items.map(item => `
          <li><span>${escapeHTML(item.text)}</span><button class="btn danger small" type="button" data-list-id="${id}" data-list-item-delete="${escapeHTML(item.id)}" aria-label="Excluir ${escapeHTML(item.text)}">Excluir</button></li>`).join("")}</ul>` : '<p class="muted">Esta lista está vazia. Adicione o primeiro item abaixo.</p>'}
        <form class="saved-list-add" data-list-add="${id}">
          <input id="listAdd-${id}" maxlength="500" required autocomplete="off" placeholder="Novo item" aria-label="Novo item em ${escapeHTML(list.name)}" value="${escapeHTML(listDrafts.get(list.id) || "")}" />
          <button class="btn" type="submit">Adicionar</button>
        </form>
        <button class="btn danger small" type="button" data-list-delete="${id}">Excluir lista</button>
      </div>
    </details>`;
  }).join("") || '<p class="notes-empty">Nenhuma lista ainda. Dê um nome, escreva os itens e clique em Salvar lista.</p>';
}

function saveTask(event) {
  event.preventDefault();
  const id = $("taskId").value || uid();
  const index = state.tasks.findIndex(item => item.id === id);
  const previous = index >= 0 ? state.tasks[index] : null;
  const deadlineValue = Number($("taskDeadlineDays").value);
  const deadlineDays = Number.isInteger(deadlineValue) && deadlineValue > 0 ? deadlineValue : null;
  const status = $("taskStatus").value;
  const createdAt = previous?.createdAt || todayInput();
  const item = {
    id,
    title: $("taskTitle").value.trim(),
    description: $("taskDescription").value.trim(),
    status: taskStatuses[status] ? status : "todo",
    createdAt,
    deadlineDays,
    dueDate: deadlineDays ? addDaysToDate(String(createdAt).slice(0, 10), deadlineDays) : "",
    completedAt: status === "done" ? (previous?.completedAt || todayInput()) : ""
  };
  if (!item.title) return;

  if (index >= 0) state.tasks[index] = item;
  else state.tasks.push(item);
  resetTaskForm();
  renderTasks();
  saveAll();
  toast(index >= 0 ? "Tarefa atualizada." : "Tarefa criada.");
}

function resetTaskForm() {
  $("taskForm").reset();
  $("taskId").value = "";
  $("taskStatus").value = "todo";
  $("taskFormTitle").textContent = "Nova tarefa";
}

function editTask(id) {
  const task = state.tasks.find(item => item.id === id);
  if (!task) return;
  $("taskId").value = task.id;
  $("taskTitle").value = task.title;
  $("taskDescription").value = task.description;
  $("taskDeadlineDays").value = task.deadlineDays || "";
  $("taskStatus").value = task.status;
  $("taskFormTitle").textContent = "Editar tarefa";
  $("taskTitle").focus();
}

function deleteTask(id) {
  const task = state.tasks.find(item => item.id === id);
  if (!task) return;
  confirmAction("Excluir tarefa", `Deseja excluir “${task.title}”?`, () => {
    state.tasks = state.tasks.filter(item => item.id !== id);
    if ($("taskId").value === id) resetTaskForm();
    renderTasks();
    saveAll();
    toast("Tarefa excluída.");
  });
}

function handleTaskBoardClick(event) {
  const editButton = event.target.closest("button[data-task-edit]");
  if (editButton) editTask(editButton.dataset.taskEdit);
  const deleteButton = event.target.closest("button[data-task-delete]");
  if (deleteButton) deleteTask(deleteButton.dataset.taskDelete);
}

function changeTaskStatus(event) {
  const select = event.target.closest("select[data-task-status]");
  if (!select) return;
  const task = state.tasks.find(item => item.id === select.dataset.taskStatus);
  if (!task || !taskStatuses[select.value]) return;
  task.status = select.value;
  task.completedAt = task.status === "done" ? (task.completedAt || todayInput()) : "";
  renderTasks();
  saveAll();
  toast(`Tarefa movida para “${taskStatuses[task.status]}”.`);
}

function isTaskOverdue(task) {
  return task.status !== "done" && validDateInput(task.dueDate) && task.dueDate < todayInput();
}

function formatDateBR(value) {
  if (!validDateInput(String(value || "").slice(0, 10))) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function renderTasks() {
  Object.keys(taskStatuses).forEach(status => {
    const tasks = state.tasks
      .filter(item => item.status === status)
      .sort((a, b) => Number(isTaskOverdue(b)) - Number(isTaskOverdue(a)) || a.createdAt.localeCompare(b.createdAt));
    $(`taskCount-${status}`).textContent = tasks.length;
    $(`taskList-${status}`).innerHTML = tasks.length ? tasks.map(task => renderTaskCard(task)).join("")
      : '<p class="task-column-empty">Nenhuma tarefa.</p>';
  });
}

function renderTaskCard(task) {
  const overdue = isTaskOverdue(task);
  const dueText = task.deadlineDays
    ? `${overdue ? "Prazo vencido" : "Prazo"}: ${formatDateBR(task.dueDate)} · ${task.deadlineDays} dia${task.deadlineDays === 1 ? "" : "s"}`
    : "Sem prazo definido";
  return `<article class="task-card task-${task.status}${overdue ? " task-overdue" : ""}">
    <div class="task-card-head">
      <strong>${escapeHTML(task.title)}</strong>
      ${overdue ? '<span class="task-overdue-badge">Atrasada</span>' : ""}
    </div>
    ${task.description ? `<p>${escapeHTML(task.description)}</p>` : ""}
    <div class="task-dates">
      <span>Criada em ${formatDateBR(task.createdAt)}</span>
      <span>${dueText}</span>
      ${task.completedAt ? `<span>Concluída em ${formatDateBR(task.completedAt)}</span>` : ""}
    </div>
    <div class="task-card-actions">
      <select data-task-status="${escapeHTML(task.id)}" aria-label="Status da tarefa ${escapeHTML(task.title)}">
        ${Object.entries(taskStatuses).map(([value, label]) => `<option value="${value}"${task.status === value ? " selected" : ""}>${label}</option>`).join("")}
      </select>
      <button class="btn secondary small" type="button" data-task-edit="${escapeHTML(task.id)}">Editar</button>
      <button class="btn danger small" type="button" data-task-delete="${escapeHTML(task.id)}">Excluir</button>
    </div>
  </article>`;
}

function togglePackingItem(event) {
  const checkbox = event.target.closest("input[data-packing-toggle]");
  if (!checkbox) return;
  const item = travelState.packingItems.find(entry => entry.id === checkbox.dataset.packingToggle);
  if (!item) return;
  item.packed = checkbox.checked;
  renderPackingList();
  saveAll();
}

function renderPackingList() {
  const packed = travelState.packingItems.filter(item => item.packed).length;
  $("packingProgress").textContent = `${packed} de ${travelState.packingItems.length} separados`;
  const categoriesToShow = Object.keys(packingCategories)
    .filter(category => category !== "other" || travelState.packingItems.some(item => item.category === "other"));
  $("packingList").innerHTML = travelState.packingItems.length ? categoriesToShow.map(category => {
    const config = packingCategories[category];
    const items = travelState.packingItems.filter(item => item.category === category);
    const itemColumns = Array.from(
      { length: Math.max(1, Math.ceil(items.length / PACKING_ITEMS_PER_COLUMN)) },
      (_, index) => items.slice(index * PACKING_ITEMS_PER_COLUMN, (index + 1) * PACKING_ITEMS_PER_COLUMN)
    );
    const groupWidth = (itemColumns.length * 230) + ((itemColumns.length - 1) * 16);
    return `<section class="packing-group" style="--packing-columns: ${itemColumns.length}; --packing-width: ${groupWidth}px">
      <header><strong>${config.label}</strong></header>
      <div class="packing-group-columns">
        ${itemColumns.map(column => `<div class="packing-group-items">${column.map(item => `
          <div class="packing-item${item.packed ? " packed" : ""}">
            <label>
              <input type="checkbox" data-packing-toggle="${escapeHTML(item.id)}"${item.packed ? " checked" : ""} />
              <span>${escapeHTML(item.text)}</span>
            </label>
          </div>`).join("")}</div>`).join("") || '<p class="muted packing-group-empty">Nenhum item.</p>'}
      </div>
    </section>`;
  }).join("") : '<p class="muted travel-empty">Nenhum item adicionado à mala.</p>';
}

function saveItineraryItem(event) {
  event.preventDefault();
  const id = $("itineraryId").value || uid();
  const item = {
    id,
    activity: $("itineraryActivity").value.trim(),
    date: $("itineraryDate").value,
    location: $("itineraryLocation").value.trim(),
    notes: $("itineraryNotes").value.trim()
  };
  if (!item.activity || !validDateInput(item.date) || !item.location) return;
  const index = travelState.itinerary.findIndex(entry => entry.id === id);
  if (index >= 0) travelState.itinerary[index] = item;
  else travelState.itinerary.push(item);
  resetItineraryForm();
  renderItinerary();
  saveAll();
  toast(index >= 0 ? "Atividade atualizada." : "Atividade adicionada ao itinerário.");
}

function resetItineraryForm() {
  $("itineraryForm").reset();
  $("itineraryId").value = "";
  $("itineraryFormTitle").textContent = "Adicionar ao itinerário";
}

function editItineraryItem(id) {
  const item = travelState.itinerary.find(entry => entry.id === id);
  if (!item) return;
  $("itineraryId").value = item.id;
  $("itineraryActivity").value = item.activity;
  $("itineraryDate").value = item.date;
  $("itineraryLocation").value = item.location;
  $("itineraryNotes").value = item.notes;
  $("itineraryFormTitle").textContent = "Editar atividade";
  $("itineraryActivity").focus();
}

function deleteItineraryItem(id) {
  const item = travelState.itinerary.find(entry => entry.id === id);
  if (!item) return;
  confirmAction("Excluir atividade", `Deseja excluir “${item.activity}”?`, () => {
    travelState.itinerary = travelState.itinerary.filter(entry => entry.id !== id);
    if ($("itineraryId").value === id) resetItineraryForm();
    renderItinerary();
    saveAll();
    toast("Atividade excluída do itinerário.");
  });
}

function handleItineraryClick(event) {
  const editButton = event.target.closest("button[data-itinerary-edit]");
  if (editButton) editItineraryItem(editButton.dataset.itineraryEdit);
  const deleteButton = event.target.closest("button[data-itinerary-delete]");
  if (deleteButton) deleteItineraryItem(deleteButton.dataset.itineraryDelete);
}

function renderItinerary() {
  const items = [...travelState.itinerary].sort((a, b) => a.date.localeCompare(b.date) || a.activity.localeCompare(b.activity, "pt-BR"));
  $("itineraryTable").innerHTML = items.length ? items.map(item => `<tr>
    <td><strong>${escapeHTML(item.activity)}</strong></td>
    <td>${formatDateBR(item.date)}</td>
    <td>${escapeHTML(item.location)}</td>
    <td>${item.notes ? escapeHTML(item.notes) : "—"}</td>
    <td><div class="actions">
      <button class="btn secondary small" type="button" data-itinerary-edit="${escapeHTML(item.id)}">Editar</button>
      <button class="btn danger small" type="button" data-itinerary-delete="${escapeHTML(item.id)}">Excluir</button>
    </div></td>
  </tr>`).join("") : '<tr><td colspan="5" class="muted">Nenhuma atividade adicionada ao itinerário.</td></tr>';
}

function renderTravel() {
  $("travelName").value = travelState.name;
  $("travelDestination").value = travelState.destination;
  $("travelDate").value = travelState.travelDate;
  renderPackingList();
  renderItinerary();
}

function buildTravelPDFReport() {
  const title = travelState.name || "Planejamento de viagem";
  const itinerary = [...travelState.itinerary].sort((a, b) => a.date.localeCompare(b.date));
  $("travelPdfReport").innerHTML = `
    <h1>${escapeHTML(title)}</h1>
    <p>Planejamento exportado em ${new Date().toLocaleDateString("pt-BR")}</p>
    <p><strong>Destino:</strong> ${escapeHTML(travelState.destination) || "—"}<br>
    <strong>Data da viagem:</strong> ${travelState.travelDate ? formatDateBR(travelState.travelDate) : "—"}</p>
    <h2>Checklist da mala</h2>
    ${Object.entries(packingCategories).map(([category, config]) => {
      const items = travelState.packingItems.filter(item => item.category === category);
      return items.length ? `<h3>${config.icon} ${config.label}</h3><ul class="travel-pdf-checklist">${items.map(item => `<li>${item.packed ? "☑" : "☐"} ${escapeHTML(item.text)}</li>`).join("")}</ul>` : "";
    }).join("") || "<p>Nenhum item cadastrado.</p>"}
    <h2>Itinerário</h2>
    <table>
      <tr><th>Atividade</th><th>Data</th><th>Local</th><th>Anotações</th></tr>
      ${itinerary.map(item => `<tr><td>${escapeHTML(item.activity)}</td><td>${formatDateBR(item.date)}</td><td>${escapeHTML(item.location)}</td><td>${escapeHTML(item.notes) || "—"}</td></tr>`).join("") || '<tr><td colspan="4">Nenhuma atividade cadastrada.</td></tr>'}
    </table>`;
}

async function exportTravelPDF() {
  try {
    if (!window.jspdf || !window.html2canvas) {
      toast("Bibliotecas de PDF não carregaram. Verifique a internet.", "error");
      return;
    }
    buildTravelPDFReport();
    const canvas = await html2canvas($("travelPdfReport"), { scale: 2, backgroundColor: "#ffffff" });
    const imageData = canvas.toDataURL("image/png");
    const pdf = new window.jspdf.jsPDF("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageHeight = (canvas.height * pageWidth) / canvas.width;
    let position = 0;
    let remaining = imageHeight;
    pdf.addImage(imageData, "PNG", 0, position, pageWidth, imageHeight);
    remaining -= pageHeight;
    while (remaining > 0) {
      position -= pageHeight;
      pdf.addPage();
      pdf.addImage(imageData, "PNG", 0, position, pageWidth, imageHeight);
      remaining -= pageHeight;
    }
    const filename = (travelState.name || "planejamento-de-viagem")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
    pdf.save(`${filename || "planejamento-de-viagem"}.pdf`);

    travelState = normalizeTravelState(null);
    resetItineraryForm();
    renderTravel();
    saveAll();
    if (remoteReady) await saveRemoteNow();
    toast("PDF exportado e planejamento de viagem concluído.");
  } catch (error) {
    console.error(error);
    toast("Não foi possível exportar o planejamento.", "error");
  }
}

function renderDashboard() {
  const t = totals();
  $("dashIncome").textContent = money(t.income);
  $("dashExpense").textContent = money(t.expense);
  $("dashBalance").textContent = money(t.balance);
  $("dashBalance").className = t.balance < 0 ? "is-negative" : "";
  $("dashFixed").textContent = money(t.fixed);
  $("dashVariable").textContent = money(t.variable);
  renderHouseAnalysis();
  renderExpenseTypePercentages();
}

function renderHouseAnalysis() {
  const incomeTotal = totals().income;
  const houseTotal = dashboardHouseExpensesTotal();
  const ratio = incomeTotal > 0 ? (houseTotal / incomeTotal) * 100 : 0;

  $("houseAnalysis").innerHTML = `
    <div class="analysis-main">
      <span class="muted">% da renda gasta com despesas da casa</span>
      <strong>${Math.round(ratio)}%</strong>
    </div>
    <div class="analysis-grid">
      <div><span>Renda total</span><strong>${money(incomeTotal)}</strong></div>
      <div><span>Despesas da casa</span><strong>${money(houseTotal)}</strong></div>
    </div>
    <p class="muted">${incomeTotal > 0 ? "Cálculo: despesas fixas e variáveis da categoria Moradia ÷ total de entradas." : "Cadastre suas entradas para calcular o percentual."}</p>
  `;
}

function renderExpenseTypePercentages() {
  const t = totals();
  const items = [
    { label: "Despesas fixas", value: t.fixed },
    { label: "Despesas variáveis", value: t.variable },
    { label: "Supermercado", value: sumSupermarketExpenses() },
    { label: "Despesas da casa", value: sumHouseExpenses(state.houseExpenses) }
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);

  $("expenseTypePercentages").innerHTML = items.map(item => {
    const percentage = total > 0 ? (item.value / total) * 100 : 0;
    return `
      <div class="expense-percent-row">
        <div class="progress-meta">
          <strong>${item.label}</strong>
          <span>${money(item.value)} · ${Math.round(percentage)}%</span>
        </div>
        <div class="bar"><span style="width:${Math.min(percentage, 100)}%"></span></div>
      </div>
    `;
  }).join("") || `<div class="muted">Nenhuma despesa cadastrada.</div>`;
}

function renderSelects() {
  const options = categories.map(c => `<option value="${c.id}">${c.icon} ${escapeHTML(c.name)}</option>`).join("");
  ["incomeCategory", "fixedCategory", "variableCategory"].forEach(id => {
    $(id).innerHTML = options;
  });
}

function saveItem(event, moduleKey) {
  event.preventDefault();
  const config = modules[moduleKey];
  const id = $(config.id).value || uid();
  const index = state[config.list].findIndex(entry => entry.id === id);
  const isExpense = moduleKey === "fixedExpenses" || moduleKey === "variableExpenses";
  const item = {
    id,
    name: $(config.name).value.trim(),
    value: Number($(config.value).value),
    categoryId: $(config.category).value,
    ...(isExpense ? {
      paid: index >= 0 ? Boolean(state[config.list][index].paid) : false,
      createdAt: index >= 0 ? (state[config.list][index].createdAt || "") : todayInput()
    } : {})
  };

  if (index >= 0) state[config.list][index] = item;
  else state[config.list].push(item);

  if (moduleKey === "incomes") syncCurrentMonthSalary();

  resetForm(moduleKey);
  renderAll();
  toast(config.saved);
}

function renderList(moduleKey) {
  const config = modules[moduleKey];
  const list = state[config.list];
  const isExpense = moduleKey === "fixedExpenses" || moduleKey === "variableExpenses";
  const rows = list.map(item => {
    const category = categoryById(item.categoryId);
    return `<tr>
      <td>${escapeHTML(item.name)}</td>
      <td class="num"><strong>${money(item.value)}</strong></td>
      <td><span class="category-chip" style="--chip:${category.color}">${category.icon} ${escapeHTML(category.name)}</span></td>
      ${isExpense ? `<td>${formatDateBR(item.createdAt)}</td><td>
        <label class="paid-check" title="Marcar como pago">
          <input type="checkbox" ${item.paid ? "checked" : ""} onchange="togglePaid('${moduleKey}', '${item.id}')" />
          <span></span>
        </label>
      </td>` : ""}
      <td><div class="actions">
        <button class="btn secondary small" onclick="editItem('${moduleKey}', '${item.id}')">Editar</button>
        <button class="btn danger small" onclick="deleteItem('${moduleKey}', '${item.id}')">Excluir</button>
      </div></td>
    </tr>`;
  }).join("");

  $(config.table).innerHTML = rows || `<tr><td colspan="${isExpense ? 6 : 4}" class="muted">${config.empty}</td></tr>`;
  $(config.total).textContent = money(sumList(list));
  $(config.footer).textContent = money(sumList(list));
}

function togglePaid(moduleKey, id) {
  if (moduleKey !== "fixedExpenses" && moduleKey !== "variableExpenses") return;
  const config = modules[moduleKey];
  const item = state[config.list].find(entry => entry.id === id);
  if (!item) return;

  item.paid = !item.paid;
  saveAll();
  renderList(moduleKey);
}

function saveSupermarketExpense(event) {
  event.preventDefault();
  const id = $("supermarketId").value || uid();
  const item = {
    id,
    value: Number($("supermarketValue").value),
    payment: $("supermarketPayment").value
  };
  const index = state.supermarketExpenses.findIndex(entry => entry.id === id);

  if (index >= 0) state.supermarketExpenses[index] = item;
  else state.supermarketExpenses.push(item);

  resetSupermarketForm();
  renderAll();
  toast("Despesa de supermercado salva.");
}

function renderSupermarketExpenses() {
  const list = state.supermarketExpenses || [];
  const rows = list.map(item => `
    <tr>
      <td>${labelSupermarketPayment(item.payment)}</td>
      <td class="num"><strong>${money(item.value)}</strong></td>
      <td><div class="actions">
        <button class="btn secondary small" onclick="editSupermarketExpense('${item.id}')">Editar</button>
        <button class="btn danger small" onclick="deleteSupermarketExpense('${item.id}')">Excluir</button>
      </div></td>
    </tr>
  `).join("");

  $("supermarketTable").innerHTML = rows || `<tr><td colspan="3" class="muted">Nenhuma despesa de supermercado cadastrada.</td></tr>`;
  $("supermarketTotal").textContent = money(sumSupermarketExpenses());
  $("supermarketFooterTotal").textContent = money(sumSupermarketExpenses());
  renderSupermarketChecklist();
}

function saveSupermarketItem(event) {
  event.preventDefault();
  const text = $("supermarketChecklistText").value.trim();
  if (!text) return;
  state.supermarketItems.push({ id: uid(), text, checked: false });
  $("supermarketChecklistForm").reset();
  renderSupermarketChecklist();
  saveAll();
  toast("Item adicionado à lista de compras.");
}

function toggleSupermarketItem(event) {
  const checkbox = event.target.closest("input[data-supermarket-item-toggle]");
  if (!checkbox) return;
  const item = state.supermarketItems.find(entry => entry.id === checkbox.dataset.supermarketItemToggle);
  if (!item) return;
  item.checked = checkbox.checked;
  renderSupermarketChecklist();
  saveAll();
}

function handleSupermarketChecklistClick(event) {
  const button = event.target.closest("button[data-supermarket-item-delete]");
  if (!button) return;
  const item = state.supermarketItems.find(entry => entry.id === button.dataset.supermarketItemDelete);
  if (!item) return;
  confirmAction("Excluir item da lista", `Deseja excluir “${item.text}”?`, () => {
    state.supermarketItems = state.supermarketItems.filter(entry => entry.id !== item.id);
    renderSupermarketChecklist();
    saveAll();
    toast("Item excluído da lista de compras.");
  });
}

function renderSupermarketChecklist() {
  const items = state.supermarketItems || [];
  const checked = items.filter(item => item.checked).length;
  $("supermarketChecklistProgress").textContent = `${checked} de ${items.length} itens comprados`;
  $("supermarketChecklist").innerHTML = items.length ? items.map(item => `
    <div class="supermarket-checklist-item${item.checked ? " checked" : ""}">
      <label>
        <input type="checkbox" data-supermarket-item-toggle="${escapeHTML(item.id)}"${item.checked ? " checked" : ""} />
        <span>${escapeHTML(item.text)}</span>
      </label>
      <button type="button" data-supermarket-item-delete="${escapeHTML(item.id)}" aria-label="Excluir ${escapeHTML(item.text)}">×</button>
    </div>
  `).join("") : '<p class="muted supermarket-checklist-empty">Nenhum item adicionado à lista.</p>';
}

function editSupermarketExpense(id) {
  const item = state.supermarketExpenses.find(entry => entry.id === id);
  if (!item) return;

  $("supermarketId").value = item.id;
  $("supermarketValue").value = item.value;
  $("supermarketPayment").value = item.payment;
  $("supermarketFormTitle").textContent = "Editar despesa de supermercado";
  openSection("supermarket");
}

function deleteSupermarketExpense(id) {
  confirmAction("Excluir despesa de supermercado", "Esta ação remove o item do mês vigente.", () => {
    state.supermarketExpenses = state.supermarketExpenses.filter(item => item.id !== id);
    renderAll();
    toast("Despesa de supermercado excluída.");
  });
}

function resetSupermarketForm() {
  $("supermarketForm").reset();
  $("supermarketId").value = "";
  $("supermarketPayment").value = "pix";
  $("supermarketFormTitle").textContent = "Nova despesa de supermercado";
}

function sumSupermarketExpenses() {
  return (state.supermarketExpenses || []).reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function labelSupermarketPayment(value) {
  return value === "cartao" ? "Cartão" : "Pix";
}

function editItem(moduleKey, id) {
  const config = modules[moduleKey];
  const item = state[config.list].find(entry => entry.id === id);
  if (!item) return;

  $(config.id).value = item.id;
  $(config.name).value = item.name;
  $(config.value).value = item.value;
  $(config.category).value = item.categoryId;
  $(config.formTitle).textContent = config.editTitle;
  openSection(config.section);
}

function deleteItem(moduleKey, id) {
  const config = modules[moduleKey];
  confirmAction("Excluir registro", "Esta ação remove o item do mês vigente.", () => {
    state[config.list] = state[config.list].filter(item => item.id !== id);
    if (moduleKey === "incomes") syncCurrentMonthSalary();
    renderAll();
    toast(config.deleted);
  });
}

function isSalaryIncome(item) {
  return String(item?.name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR") === "salario";
}

function currentSalaryTotal() {
  return state.incomes
    .filter(isSalaryIncome)
    .reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function setSalaryForReceiptMonth(receiptMonth, value) {
  const existing = workState.salaries.find(item => item.receiptMonth === receiptMonth);
  workState.salaries = workState.salaries.filter(item => item.receiptMonth !== receiptMonth);
  if (value > 0) {
    workState.salaries.push({
      receiptMonth,
      competence: existing?.competence || previousMonthKey(receiptMonth),
      paymentDate: existing?.paymentDate || `${receiptMonth}-15`,
      value
    });
  }
  workState.salaries.sort((a, b) => a.receiptMonth.localeCompare(b.receiptMonth));
}

function syncCurrentMonthSalary() {
  setSalaryForReceiptMonth(currentMonthKey(), currentSalaryTotal());
}

function importSalaryFromEntries(receiptMonth) {
  const salary = currentSalaryTotal();
  const alreadyRecorded = workState.salaries.some(item => item.receiptMonth === receiptMonth);
  if (salary <= 0 || alreadyRecorded) return false;
  setSalaryForReceiptMonth(receiptMonth, salary);
  return true;
}

function renderWork() {
  const currentYear = new Date().getFullYear();
  const selectedBeforeRender = Number($("workYearFilter").value);
  const years = [...new Set([
    currentYear,
    ...workState.salaries.map(item => Number(item.competence.slice(0, 4)))
  ])].sort((a, b) => b - a);
  const selectedYear = years.includes(selectedBeforeRender) ? selectedBeforeRender : currentYear;

  $("workYearFilter").innerHTML = years
    .map(year => `<option value="${year}"${year === selectedYear ? " selected" : ""}>${year}</option>`)
    .join("");

  const salaryByMonth = new Map(workState.salaries
    .filter(item => Number(item.competence.slice(0, 4)) === selectedYear)
    .map(item => [Number(item.competence.slice(5, 7)), item]));
  const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long" });
  let annualTotal = 0;

  $("workSalaryTable").innerHTML = Array.from({ length: 12 }, (_, index) => {
    const monthNumber = index + 1;
    const salary = salaryByMonth.get(monthNumber);
    if (salary) annualTotal += salary.value;
    const monthLabel = monthFormatter.format(new Date(selectedYear, index, 1));
    const paymentDate = salary
      ? new Date(`${salary.paymentDate}T00:00:00`).toLocaleDateString("pt-BR")
      : "—";
    return `<tr>
      <td class="work-month">${monthLabel}${salary ? `<small>Ciclo ${workCycleLabel(salary.competence)}</small>` : ""}</td>
      <td>${paymentDate}</td>
      <td class="num"><strong>${salary ? money(salary.value) : "—"}</strong></td>
      <td>${salary ? `<button class="btn secondary small" type="button" data-work-salary="${salary.receiptMonth}">Editar</button>` : ""}</td>
    </tr>`;
  }).join("");

  $("workAnnualTotal").textContent = money(annualTotal);
  renderWorkOvertimeInput();
}

function formatHours(value) {
  return Number(value || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function renderWorkOvertimeInput() {
  $("workOvertimeHours").value = workState.overtimeHours || "";
  $("workOvertimeCurrent").textContent = `${formatHours(workState.overtimeHours)} h`;
  $("workOvertimeUpdatedAt").textContent = workState.overtimeUpdatedAt
    ? new Date(workState.overtimeUpdatedAt).toLocaleDateString("pt-BR")
    : "—";
}

function saveWorkOvertime(event) {
  event.preventDefault();
  const hours = Number($("workOvertimeHours").value);
  if (!Number.isFinite(hours) || hours < 0) return;

  workState.overtimeHours = hours;
  workState.overtimeUpdatedAt = new Date().toISOString();
  renderWork();
  saveAll();
  toast(hours > 0 ? "Horas extras salvas." : "Registro de horas extras removido.");
}

function workCycleLabel(competence) {
  const [year, month] = competence.split("-").map(Number);
  const start = new Date(year, month - 1, 15);
  const end = new Date(year, month, 14);
  const format = date => date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${format(start)} a ${format(end)}`;
}

function openWorkSalaryEdit(receiptMonth) {
  const salary = workState.salaries.find(item => item.receiptMonth === receiptMonth);
  if (!salary) return;
  $("workSalaryReceiptMonth").value = salary.receiptMonth;
  $("workSalaryCompetence").value = salary.competence;
  $("workSalaryPaymentDate").value = salary.paymentDate;
  $("workSalaryPaymentDate").min = `${salary.receiptMonth}-01`;
  const [year, month] = salary.receiptMonth.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  $("workSalaryPaymentDate").max = `${salary.receiptMonth}-${String(lastDay).padStart(2, "0")}`;
  $("workSalaryValue").value = salary.value.toFixed(2);
  $("workSalaryForm").hidden = false;
  $("workSalaryCompetence").focus();
}

function closeWorkSalaryEdit() {
  $("workSalaryForm").reset();
  $("workSalaryReceiptMonth").value = "";
  $("workSalaryForm").hidden = true;
}

function saveWorkSalaryAdjustment(event) {
  event.preventDefault();
  const receiptMonth = $("workSalaryReceiptMonth").value;
  const competence = $("workSalaryCompetence").value;
  const paymentDate = $("workSalaryPaymentDate").value;
  const salary = workState.salaries.find(item => item.receiptMonth === receiptMonth);
  if (!salary || !validMonthKey(competence) || !validDateInput(paymentDate)) return;
  if (!paymentDate.startsWith(`${receiptMonth}-`)) {
    toast("A data de recebimento deve permanecer no mês em que a entrada foi cadastrada.", "error");
    return;
  }
  const competenceInUse = workState.salaries.some(item => item.receiptMonth !== receiptMonth && item.competence === competence);
  if (competenceInUse) {
    toast("Já existe um salário registrado para essa competência.", "error");
    return;
  }

  salary.competence = competence;
  salary.paymentDate = paymentDate;
  closeWorkSalaryEdit();
  renderWork();
  saveAll();
  toast("Competência e data de recebimento atualizadas.");
}

function resetForm(moduleKey) {
  const config = modules[moduleKey];
  const formId = config.section === "incomes" ? "incomeForm" : `${config.section}Form`;
  $(formId).reset();
  $(config.id).value = "";
  $(config.formTitle).textContent = config.newTitle;
}

function saveCategory(event) {
  event.preventDefault();
  const id = $("categoryId").value || uid();
  const item = {
    id,
    name: $("categoryName").value.trim(),
    icon: $("categoryIcon").value.trim() || "🏷️",
    color: $("categoryColor").value
  };
  const index = categories.findIndex(c => c.id === id);
  if (index >= 0) categories[index] = item;
  else categories.push(item);

  resetCategoryForm();
  renderAll();
  toast("Categoria salva.");
}

function renderCategories() {
  $("categoriesList").innerHTML = categories.map(c => {
    const usage = [...state.incomes, ...expenseItems()].filter(item => item.categoryId === c.id).length;
    return `<article class="category-item">
      <div class="row-between">
        <span class="category-chip" style="--chip:${c.color}">${c.icon} ${escapeHTML(c.name)}</span>
        <span class="muted">${usage} registros</span>
      </div>
      <div class="actions">
        <button class="btn secondary small" onclick="editCategory('${c.id}')">Editar</button>
        <button class="btn danger small" onclick="deleteCategory('${c.id}')">Excluir</button>
      </div>
    </article>`;
  }).join("");
}

function editCategory(id) {
  const category = categories.find(item => item.id === id);
  if (!category) return;

  $("categoryId").value = category.id;
  $("categoryName").value = category.name;
  // ALTERADO: atualiza o input hidden e o botão visual do picker
  $("categoryIcon").value = category.icon;
  $("emojiTrigger").textContent = category.icon;
  $("categoryColor").value = category.color;
  $("categoryFormTitle").textContent = "Editar categoria";
}

function deleteCategory(id) {
  const inUse = [...state.incomes, ...expenseItems()].some(item => item.categoryId === id);
  if (inUse) {
    toast("Categoria em uso não pode ser excluída.", "error");
    return;
  }

  confirmAction("Excluir categoria", "A categoria será removida definitivamente.", () => {
    categories = categories.filter(category => category.id !== id);
    renderAll();
    toast("Categoria excluída.");
  });
}

function resetCategoryForm() {
  $("categoryForm").reset();
  $("categoryId").value = "";
  // ALTERADO: reseta o input hidden e o botão visual do picker
  $("categoryIcon").value = "🏷️";
  $("emojiTrigger").textContent = "🏷️";
  $("categoryColor").value = "#0f8f7f";
  $("categoryFormTitle").textContent = "Nova categoria";
}

function houseExpenseInputIds() {
  return ["houseExpenseRent", "houseExpenseCondo", "houseExpenseGas", "houseExpenseEnergy", "houseExpenseInternet"];
}

function openHouseExpenses() {
  renderHouseExpenses();
  $("houseExpensesModal").classList.add("active");
}

function closeHouseExpenses() {
  $("houseExpensesModal").classList.remove("active");
}

function houseExpensesFromInputs() {
  return {
    rent: Number($("houseExpenseRent").value || 0),
    condo: Number($("houseExpenseCondo").value || 0),
    gas: Number($("houseExpenseGas").value || 0),
    energy: Number($("houseExpenseEnergy").value || 0),
    internet: Number($("houseExpenseInternet").value || 0)
  };
}

function sumHouseExpenses(expenses = state.houseExpenses) {
  return Object.values(expenses || {}).reduce((sum, value) => sum + Number(value || 0), 0);
}

function renderHouseExpenses() {
  const expenses = state.houseExpenses || emptyState().houseExpenses;
  $("houseExpenseRent").value = expenses.rent || "";
  $("houseExpenseCondo").value = expenses.condo || "";
  $("houseExpenseGas").value = expenses.gas || "";
  $("houseExpenseEnergy").value = expenses.energy || "";
  $("houseExpenseInternet").value = expenses.internet || "";
  $("houseExpensesTotal").textContent = money(sumHouseExpenses(expenses));
}

function renderHouseExpensesPreview() {
  $("houseExpensesTotal").textContent = money(sumHouseExpenses(houseExpensesFromInputs()));
}

function saveHouseExpenses(event) {
  event.preventDefault();
  state.houseExpenses = houseExpensesFromInputs();
  state.house.total = sumHouseExpenses(state.houseExpenses);
  renderHouseExpenses();
  renderHouse();
  saveAll();
  toast("Despesas da casa salvas.");
}

function openHouseSplit() {
  renderHouse();
  $("houseModal").classList.add("active");
}

function closeHouseSplit() {
  $("houseModal").classList.remove("active");
}

function houseFromInputs() {
  return {
    person1: $("housePerson1").value.trim(),
    income1: Number($("houseIncome1").value || 0),
    person2: $("housePerson2").value.trim(),
    income2: Number($("houseIncome2").value || 0),
    total: sumHouseExpenses(state.houseExpenses)
  };
}

function saveHouse(event) {
  event.preventDefault();
  state.house = houseFromInputs();
  renderHouseResult(state.house);
  saveAll();
  toast("Rateio salvo.");
}

function renderHouse() {
  const house = state.house || emptyState().house;
  const total = sumHouseExpenses(state.houseExpenses);
  const houseWithCurrentTotal = { ...house, total };
  $("housePerson1").value = house.person1 || "";
  $("houseIncome1").value = house.income1 || "";
  $("housePerson2").value = house.person2 || "";
  $("houseIncome2").value = house.income2 || "";
  $("houseTotal").value = total.toFixed(2) || "";
  renderHouseResult(houseWithCurrentTotal);
}

function renderHousePreview() {
  renderHouseResult(houseFromInputs());
}

function houseResultRows(data = state.house) {
  const house = data || emptyState().house;
  const incomeTotal = Number(house.income1 || 0) + Number(house.income2 || 0);
  return [1, 2].map(n => {
    const ratio = incomeTotal > 0 ? Number(house[`income${n}`] || 0) / incomeTotal : 0;
    return {
      name: house[`person${n}`] || `Pessoa ${n}`,
      ratio,
      value: ratio * Number(house.total || 0)
    };
  });
}

function renderHouseResult(data) {
  $("houseResult").innerHTML = houseResultRows(data).map(item => `
    <article class="person-result">
      <span class="muted">${escapeHTML(item.name)} · ${Math.round(item.ratio * 100)}%</span>
      <strong>${money(item.value)}</strong>
    </article>
  `).join("");
}

function investmentAssetById(id) {
  return investmentState.assets.find(asset => asset.id === id);
}

/* Implementação anterior de saldo manual/CDI mantida apenas como referência histórica.
function investmentMovementTotals(assetId = null) {
  const movements = investmentState.movements.filter(item => !assetId || item.assetId === assetId);
  return movements.reduce((totals, item) => {
    totals[item.type] += Number(item.value || 0);
    return totals;
  }, { contribution: 0, withdrawal: 0, income: 0, fee: 0 });
}

function investmentSummary(assetId = null) {
  const movementTotals = investmentMovementTotals(assetId);
  const current = investmentState.assets
    .filter(asset => !assetId || asset.id === assetId)
    .reduce((sum, asset) => sum + Number(asset.currentValue || 0), 0);
  const netContributed = movementTotals.contribution - movementTotals.withdrawal;
  const result = current + movementTotals.income - netContributed;
  const percentage = netContributed > 0 ? (result / netContributed) * 100 : 0;
  return { ...movementTotals, current, netContributed, result, percentage };
}

function investmentMovementsForMonth(month, type = null) {
  return investmentState.movements
    .filter(item => item.date.slice(0, 7) === month && (!type || item.type === type))
    .reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function renderInvestments() {
  const summary = investmentSummary();
  $("investmentPatrimony").textContent = money(summary.current);
  $("investmentNetContributed").textContent = money(summary.netContributed);
  $("investmentResult").textContent = `${money(summary.result)} · ${summary.percentage.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  $("investmentResult").classList.toggle("negative-value", summary.result < 0);
  $("investmentIncome").textContent = money(summary.income);

  renderInvestmentSelects();
  renderInvestmentYieldFields();
  renderCdiSyncStatus();
  renderInvestmentTable();
  renderMovementHistory();
  renderInvestmentCharts();
}

function renderInvestmentSelects() {
  const movementValue = $("movementInvestment").value;
  const filterValue = $("movementAssetFilter").value;
  const options = investmentState.assets
    .map(asset => `<option value="${asset.id}">${escapeHTML(asset.name)}</option>`)
    .join("");

  $("movementInvestment").innerHTML = options || `<option value="">Cadastre um investimento primeiro</option>`;
  $("movementInvestment").value = investmentAssetById(movementValue) ? movementValue : (investmentState.assets[0]?.id || "");
  $("movementAssetFilter").innerHTML = `<option value="">Todos</option>${options}`;
  $("movementAssetFilter").value = investmentAssetById(filterValue) ? filterValue : "";
  $("movementForm").querySelector('button[type="submit"]').disabled = !investmentState.assets.length;
}

function renderInvestmentTable() {
  const rows = investmentState.assets.map(asset => {
    const summary = investmentSummary(asset.id);
    const type = investmentTypes[asset.type] || investmentTypes.other;
    const resultClass = summary.result < 0 ? "negative-value" : "positive-value";
    return `<tr>
      <td><strong>${escapeHTML(asset.name)}</strong></td>
      <td><span class="category-chip" style="background:${type.color}">${type.label}</span></td>
      <td>${escapeHTML(asset.institution)}</td>
      <td>${asset.yieldMode === "cdi" ? `<span class="status cdi-status">${Number(asset.cdiPercentage).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do CDI</span>` : `<span class="muted">Manual</span>`}</td>
      <td>${money(summary.netContributed)}</td>
      <td><strong>${money(summary.current)}</strong></td>
      <td class="${resultClass}"><strong>${money(summary.result)}</strong> · ${summary.percentage.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</td>
      <td><div class="actions">
        <button class="btn secondary small" onclick="editInvestment('${asset.id}')">Atualizar</button>
        <button class="btn danger small" onclick="deleteInvestment('${asset.id}')">Excluir</button>
      </div></td>
    </tr>`;
  }).join("");
  const total = investmentSummary();

  $("investmentTable").innerHTML = rows || `<tr><td colspan="8" class="muted">Nenhum investimento cadastrado.</td></tr>`;
  $("investmentTableNetTotal").textContent = money(total.netContributed);
  $("investmentTableValueTotal").textContent = money(total.current);
  $("investmentTableResultTotal").textContent = money(total.result);
}

function saveInvestment(event) {
  event.preventDefault();
  const id = $("investmentId").value || uid();
  const index = investmentState.assets.findIndex(asset => asset.id === id);
  const isNew = index < 0;
  const previous = isNew ? null : investmentState.assets[index];
  const yieldMode = $("investmentYieldMode").value;
  const inputValue = Number($("investmentCurrentValue").value || 0);
  const inputBaseDate = $("investmentBaseDate").value || todayInput();
  const shouldResetCdiBase = yieldMode === "cdi" && (
    isNew ||
    previous?.yieldMode !== "cdi" ||
    previous?.cdiBaseDate !== inputBaseDate ||
    Math.abs(Number(previous?.currentValue || 0) - inputValue) > 0.011
  );
  const asset = {
    ...(previous || {}),
    id,
    name: $("investmentName").value.trim(),
    type: $("investmentType").value,
    institution: $("investmentInstitution").value.trim(),
    currentValue: inputValue,
    yieldMode,
    cdiPercentage: Number($("investmentCdiPercentage").value || 100),
    cdiBaseDate: shouldResetCdiBase ? inputBaseDate : (previous?.cdiBaseDate || inputBaseDate),
    cdiBaseValue: shouldResetCdiBase ? inputValue : Number(previous?.cdiBaseValue ?? inputValue)
  };

  if (isNew) investmentState.assets.push(asset);
  else investmentState.assets[index] = asset;

  const informedInitialContribution = Number($("investmentInitialContribution").value || 0);
  const initialContribution = isNew && yieldMode === "cdi" && informedInitialContribution <= 0
    ? asset.cdiBaseValue
    : informedInitialContribution;
  if (isNew && initialContribution > 0) {
    investmentState.movements.push({
      id: uid(), assetId: id, date: yieldMode === "cdi" ? asset.cdiBaseDate : todayInput(), type: "contribution", value: initialContribution, note: "Aporte inicial"
    });
  }

  if (asset.yieldMode === "cdi") recalculateCdiAsset(asset);

  recordInvestmentSnapshot();
  resetInvestmentForm();
  renderAll();
  if (asset.yieldMode === "cdi") refreshCdiRates({ silent: true });
  toast(isNew ? "Investimento cadastrado." : (shouldResetCdiBase ? "Saldo-base do investimento atualizado." : "Investimento atualizado."));
}

function editInvestment(id) {
  const asset = investmentAssetById(id);
  if (!asset) return;
  $("investmentId").value = asset.id;
  $("investmentName").value = asset.name;
  $("investmentType").value = asset.type;
  $("investmentInstitution").value = asset.institution;
  $("investmentYieldMode").value = asset.yieldMode || "manual";
  $("investmentCdiPercentage").value = asset.cdiPercentage ?? 100;
  $("investmentBaseDate").value = asset.cdiBaseDate || todayInput();
  $("investmentCurrentValue").value = Number(asset.currentValue || 0).toFixed(2);
  $("investmentInitialContribution").value = "";
  $("investmentInitialContribution").disabled = true;
  $("investmentFormTitle").textContent = "Atualizar investimento";
  renderInvestmentYieldFields();
  openSection("investments");
  $("investmentName").focus();
}

function deleteInvestment(id) {
  const asset = investmentAssetById(id);
  if (!asset) return;
  confirmAction(
    "Excluir investimento",
    `O investimento ${asset.name} e todo o histórico ligado a ele serão apagados definitivamente.`,
    () => {
      investmentState.assets = investmentState.assets.filter(item => item.id !== id);
      investmentState.movements = investmentState.movements.filter(item => item.assetId !== id);
      resetInvestmentForm();
      resetMovementForm();
      recordInvestmentSnapshot();
      renderAll();
      toast("Investimento excluído.");
    }
  );
}

function resetInvestmentForm() {
  $("investmentForm").reset();
  $("investmentId").value = "";
  $("investmentInitialContribution").disabled = false;
  $("investmentType").value = "fixed_income";
  $("investmentYieldMode").value = "manual";
  $("investmentCdiPercentage").value = "100";
  $("investmentBaseDate").value = todayInput();
  $("investmentFormTitle").textContent = "Novo investimento";
  renderInvestmentYieldFields();
}

function renderInvestmentYieldFields() {
  const isCdi = $("investmentYieldMode").value === "cdi";
  $("investmentCdiPercentageField").hidden = !isCdi;
  $("investmentBaseDateField").hidden = !isCdi;
  $("investmentCdiHelp").hidden = !isCdi;
  $("investmentCdiPercentage").required = isCdi;
  $("investmentBaseDate").required = isCdi;
  $("investmentCurrentValueLabel").textContent = isCdi ? "Saldo na data-base" : "Saldo atual";
  if (isCdi && !$("investmentBaseDate").value) $("investmentBaseDate").value = todayInput();
}

function movementBalanceEffect(movement) {
  if (movement.type === "contribution") return Number(movement.value || 0);
  if (movement.type === "withdrawal" || movement.type === "fee") return -Number(movement.value || 0);
  return 0;
}

function applyMovementToBalance(movement, direction = 1) {
  const asset = investmentAssetById(movement.assetId);
  if (!asset) return;
  asset.currentValue = Number(asset.currentValue || 0) + movementBalanceEffect(movement) * direction;
}

function clampInvestmentBalances() {
  investmentState.assets.forEach(asset => {
    asset.currentValue = Math.max(0, Number(asset.currentValue || 0));
  });
}

function recalculateCdiAsset(asset) {
  if (!asset || asset.yieldMode !== "cdi") return Number(asset?.currentValue || 0);
  const baseDate = validDateInput(asset.cdiBaseDate) ? asset.cdiBaseDate : todayInput();
  const today = todayInput();
  const rateByDate = new Map(investmentState.cdiRates
    .filter(item => item.date > baseDate && item.date <= today)
    .map(item => [item.date, Number(item.value || 0)]));
  const movementsByDate = new Map();

  investmentState.movements
    .filter(item => item.assetId === asset.id && item.date > baseDate && item.date <= today)
    .forEach(item => {
      if (!movementsByDate.has(item.date)) movementsByDate.set(item.date, []);
      movementsByDate.get(item.date).push(item);
    });

  const dates = [...new Set([...rateByDate.keys(), ...movementsByDate.keys()])].sort();
  let balance = Math.max(0, Number(asset.cdiBaseValue ?? asset.currentValue ?? 0));
  let lastRateDate = "";

  dates.forEach(date => {
    if (rateByDate.has(date)) {
      const dailyCdi = rateByDate.get(date) / 100;
      balance *= 1 + dailyCdi * (Number(asset.cdiPercentage || 0) / 100);
      lastRateDate = date;
    }
    (movementsByDate.get(date) || []).forEach(movement => {
      balance += movementBalanceEffect(movement);
    });
    balance = Math.max(0, balance);
  });

  asset.currentValue = balance;
  asset.cdiLastRateDate = lastRateDate;
  return balance;
}

function recalculateAllCdiAssets() {
  investmentState.assets.filter(asset => asset.yieldMode === "cdi").forEach(recalculateCdiAsset);
}

function renderCdiSyncStatus() {
  const cdiAssets = investmentState.assets.filter(asset => asset.yieldMode === "cdi");
  const button = $("refreshCdiRates");
  button.disabled = !cdiAssets.length;

  if (!cdiAssets.length) {
    $("cdiSyncStatus").textContent = "Nenhum investimento automático cadastrado.";
    return;
  }
  if (cdiSyncMessage) {
    $("cdiSyncStatus").textContent = cdiSyncMessage;
    return;
  }

  const lastRate = [...investmentState.cdiRates].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!lastRate) {
    $("cdiSyncStatus").textContent = "Aguardando a primeira sincronização com o Banco Central.";
    return;
  }
  const rateDate = new Date(`${lastRate.date}T00:00:00`).toLocaleDateString("pt-BR");
  const syncDate = investmentState.cdiLastSync
    ? new Date(investmentState.cdiLastSync).toLocaleString("pt-BR")
    : "não informada";
  $("cdiSyncStatus").textContent = `CDI disponível até ${rateDate}. Última consulta: ${syncDate}.`;
}

function bcbDate(value) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function addYearsToDate(value, years) {
  const date = new Date(`${value}T12:00:00`);
  date.setFullYear(date.getFullYear() + years);
  return date.toISOString().slice(0, 10);
}

async function refreshCdiRates({ silent = false } = {}) {
  const cdiAssets = investmentState.assets.filter(asset => asset.yieldMode === "cdi");
  if (!cdiAssets.length) {
    cdiSyncMessage = "";
    renderCdiSyncStatus();
    return;
  }

  const button = $("refreshCdiRates");
  button.disabled = true;
  cdiSyncMessage = "Consultando as taxas diárias do Banco Central...";
  renderCdiSyncStatus();

  try {
    const today = todayInput();
    const neededStart = cdiAssets.map(asset => asset.cdiBaseDate).filter(validDateInput).sort()[0] || today;
    const cachedDates = investmentState.cdiRates.map(item => item.date).sort();
    let periodStart = cachedDates.length && cachedDates[0] <= neededStart
      ? addDaysToDate(cachedDates[cachedDates.length - 1], 1)
      : neededStart;
    const received = [];

    while (periodStart <= today) {
      const nineYearsLater = addYearsToDate(periodStart, 9);
      const periodEnd = nineYearsLater < today ? nineYearsLater : today;
      const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${encodeURIComponent(bcbDate(periodStart))}&dataFinal=${encodeURIComponent(bcbDate(periodEnd))}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Banco Central respondeu com status ${response.status}`);
      const data = await response.json();
      data.forEach(item => {
        const [day, month, year] = String(item.data || "").split("/");
        const value = Number(String(item.valor || "").replace(",", "."));
        if (year && Number.isFinite(value)) received.push({ date: `${year}-${month}-${day}`, value });
      });
      periodStart = addDaysToDate(periodEnd, 1);
    }

    const merged = new Map(investmentState.cdiRates.map(item => [item.date, item]));
    received.forEach(item => merged.set(item.date, item));
    investmentState.cdiRates = [...merged.values()].sort((a, b) => a.date.localeCompare(b.date));
    investmentState.cdiLastSync = new Date().toISOString();
    cdiSyncMessage = "";
    recalculateAllCdiAssets();
    recordInvestmentSnapshot();
    renderAll();
    if (!silent) toast("CDI atualizado e investimentos recalculados.");
  } catch (error) {
    console.error(error);
    cdiSyncMessage = "Não foi possível consultar o Banco Central. Usando as taxas já salvas no navegador.";
    renderCdiSyncStatus();
    if (!silent) toast("Não foi possível atualizar o CDI. Verifique a conexão.", "error");
  } finally {
    button.disabled = false;
    renderCdiSyncStatus();
  }
}

function saveInvestmentMovement(event) {
  event.preventDefault();
  if (!investmentAssetById($("movementInvestment").value)) {
    toast("Cadastre um investimento antes da movimentação.", "error");
    return;
  }

  const id = $("movementId").value || uid();
  const index = investmentState.movements.findIndex(item => item.id === id);
  const previous = index >= 0 ? investmentState.movements[index] : null;
  const previousAsset = previous ? investmentAssetById(previous.assetId) : null;
  if (previous && previousAsset?.yieldMode !== "cdi") applyMovementToBalance(previous, -1);

  const movement = {
    id,
    assetId: $("movementInvestment").value,
    date: $("movementDate").value,
    type: $("movementType").value,
    value: Number($("movementValue").value),
    note: $("movementNote").value.trim()
  };
  const targetAsset = investmentAssetById(movement.assetId);
  if (targetAsset?.yieldMode !== "cdi" && Number(targetAsset.currentValue || 0) + movementBalanceEffect(movement) < 0) {
    if (previous && previousAsset?.yieldMode !== "cdi") applyMovementToBalance(previous);
    clampInvestmentBalances();
    toast("O valor da saída não pode ser maior que o saldo do investimento.", "error");
    return;
  }
  if (index >= 0) investmentState.movements[index] = movement;
  else investmentState.movements.push(movement);
  if (targetAsset.yieldMode === "cdi") recalculateCdiAsset(targetAsset);
  else applyMovementToBalance(movement);
  if (previousAsset?.yieldMode === "cdi" && previousAsset.id !== targetAsset.id) recalculateCdiAsset(previousAsset);
  clampInvestmentBalances();

  recordInvestmentSnapshot();
  resetMovementForm();
  renderAll();
  toast("Movimentação salva e saldo atualizado.");
}

function renderMovementHistory() {
  const month = $("movementMonthFilter").value;
  const assetId = $("movementAssetFilter").value;
  const movements = [...investmentState.movements]
    .filter(item => (!month || item.date.slice(0, 7) === month) && (!assetId || item.assetId === assetId))
    .sort((a, b) => b.date.localeCompare(a.date));

  $("movementTable").innerHTML = movements.map(item => {
    const asset = investmentAssetById(item.assetId);
    return `<tr>
      <td>${new Date(`${item.date}T00:00:00`).toLocaleDateString("pt-BR")}</td>
      <td>${escapeHTML(asset?.name || "Investimento removido")}</td>
      <td><span class="status movement-${item.type}">${movementTypes[item.type]}</span></td>
      <td><strong>${money(item.value)}</strong></td>
      <td>${escapeHTML(item.note || "—")}</td>
      <td><div class="actions">
        <button class="btn secondary small" onclick="editInvestmentMovement('${item.id}')">Editar</button>
        <button class="btn danger small" onclick="deleteInvestmentMovement('${item.id}')">Excluir</button>
      </div></td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="muted">Nenhuma movimentação encontrada para os filtros selecionados.</td></tr>`;
}

function editInvestmentMovement(id) {
  const movement = investmentState.movements.find(item => item.id === id);
  if (!movement) return;
  $("movementId").value = movement.id;
  $("movementInvestment").value = movement.assetId;
  $("movementDate").value = movement.date;
  $("movementType").value = movement.type;
  $("movementValue").value = movement.value;
  $("movementNote").value = movement.note;
  $("movementFormTitle").textContent = "Editar movimentação";
  openSection("investments");
}

function deleteInvestmentMovement(id) {
  const movement = investmentState.movements.find(item => item.id === id);
  if (!movement) return;
  confirmAction("Excluir movimentação", "O registro será removido e o saldo do investimento será recalculado.", () => {
    const asset = investmentAssetById(movement.assetId);
    if (asset?.yieldMode !== "cdi") applyMovementToBalance(movement, -1);
    investmentState.movements = investmentState.movements.filter(item => item.id !== id);
    if (asset?.yieldMode === "cdi") recalculateCdiAsset(asset);
    clampInvestmentBalances();
    recordInvestmentSnapshot();
    renderAll();
    toast("Movimentação excluída.");
  });
}

function resetMovementForm() {
  $("movementForm").reset();
  $("movementId").value = "";
  $("movementDate").value = todayInput();
  $("movementType").value = "contribution";
  $("movementFormTitle").textContent = "Nova movimentação";
  renderInvestmentSelects();
}

function clearMovementFilters() {
  $("movementMonthFilter").value = "";
  $("movementAssetFilter").value = "";
  renderMovementHistory();
}

function recordInvestmentSnapshot() {
  const snapshot = { date: todayInput(), total: investmentSummary().current };
  const index = investmentState.snapshots.findIndex(item => item.date === snapshot.date);
  if (index >= 0) investmentState.snapshots[index] = snapshot;
  else investmentState.snapshots.push(snapshot);
  investmentState.snapshots.sort((a, b) => a.date.localeCompare(b.date));
}

function renderInvestmentCharts() {
  if (!window.Chart) return;
  const grouped = Object.keys(investmentTypes).map(type => ({
    type,
    value: investmentState.assets
      .filter(asset => asset.type === type)
      .reduce((sum, asset) => sum + Number(asset.currentValue || 0), 0)
  })).filter(item => item.value > 0);
  const snapshots = [...investmentState.snapshots].sort((a, b) => a.date.localeCompare(b.date));

  if (investmentAllocationChart) investmentAllocationChart.destroy();
  investmentAllocationChart = new Chart($("investmentAllocationChart"), {
    type: "doughnut",
    data: {
      labels: grouped.length ? grouped.map(item => investmentTypes[item.type].label) : ["Sem investimentos"],
      datasets: [{
        data: grouped.length ? grouped.map(item => item.value) : [1],
        backgroundColor: grouped.length ? grouped.map(item => investmentTypes[item.type].color) : ["#dbe7ec"],
        borderWidth: 0
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  if (investmentEvolutionChart) investmentEvolutionChart.destroy();
  investmentEvolutionChart = new Chart($("investmentEvolutionChart"), {
    type: "line",
    data: {
      labels: snapshots.length ? snapshots.map(item => new Date(`${item.date}T00:00:00`).toLocaleDateString("pt-BR")) : ["Sem histórico"],
      datasets: [{
        label: "Patrimônio",
        data: snapshots.length ? snapshots.map(item => item.total) : [0],
        borderColor: "#1466d8",
        backgroundColor: "rgba(20, 102, 216, .15)",
        fill: true,
        tension: .25
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
  });
}

*/

// A carteira simplificada usa somente as movimentações para calcular os saldos.
function estimateFixedIncomeCdi(asset, state = investmentState, today = todayInput()) {
  if (asset.type !== "fixed_income" || asset.cdiPercentage == null) return null;
  const movements = state.movements.filter(item => item.assetId === asset.id && item.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!movements.length) return { balance: 0, income: 0, lastRateDate: "" };
  const start = movements[0].date;
  if (!state.cdiCoverageStart || state.cdiCoverageStart > start || state.cdiCoverageEnd < start) return null;
  const end = asset.maturityDate && asset.maturityDate < today ? asset.maturityDate : today;
  const rates = new Map((state.cdiRates || []).filter(item => item.date >= start && item.date <= end).map(item => [item.date, item.value]));
  const grouped = new Map();
  movements.forEach(item => {
    if (!grouped.has(item.date)) grouped.set(item.date, []);
    grouped.get(item.date).push(item);
  });
  let balance = 0;
  let net = 0;
  let lastRateDate = "";
  [...new Set([...grouped.keys(), ...rates.keys()])].sort().forEach(date => {
    const daily = grouped.get(date) || [];
    const entries = daily.filter(item => ["contribution", "purchase"].includes(item.type)).reduce((sum, item) => sum + Number(item.value), 0);
    const exits = daily.filter(item => ["withdrawal", "sale"].includes(item.type)).reduce((sum, item) => sum + Number(item.value), 0);
    balance -= exits;
    if (rates.has(date)) {
      balance += Math.max(0, balance) * rates.get(date) / 100 * asset.cdiPercentage / 100;
      lastRateDate = date;
    }
    balance += entries;
    net += entries - exits;
  });
  return { balance, income: balance - net, lastRateDate };
}

function renderFixedIncomeCdiStatus() {
  const latest = (investmentState.cdiRates || []).map(item => item.date).sort().pop();
  $("updateFixedIncomeCdi").disabled = fixedIncomeCdiBusy;
  $("fixedIncomeCdiStatus").textContent = fixedIncomeCdiBusy ? "Consultando CDI no Banco Central..."
    : fixedIncomeCdiError || (latest ? `CDI disponível até ${formatDateBR(latest)}. Última consulta: ${new Date(investmentState.cdiLastSync).toLocaleString("pt-BR")}.`
      : "Informe o percentual do CDI e registre um aporte para calcular a estimativa.");
}

async function syncFixedIncomeCdi(force = false) {
  if (fixedIncomeCdiBusy) return;
  const state = investmentState;
  const ids = new Set(state.assets.filter(asset => asset.type === "fixed_income" && asset.cdiPercentage != null).map(asset => asset.id));
  const today = todayInput();
  const start = state.movements.filter(item => ids.has(item.assetId) && item.date <= today).map(item => item.date).sort()[0];
  if (!start) return;
  const key = `${start}:${today}:${state.cdiLastSync || ""}`;
  if (!force && (fixedIncomeCdiAttempt === key || (state.cdiCoverageStart <= start && state.cdiCoverageEnd >= today))) return;
  fixedIncomeCdiAttempt = key;
  fixedIncomeCdiBusy = true;
  fixedIncomeCdiError = "";
  renderFixedIncomeCdiStatus();
  const shiftDay = value => { const date = new Date(`${value}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10); };
  const apiDate = value => value.split("-").reverse().join("/");
  try {
    const rates = new Map((state.cdiRates || []).map(item => [item.date, item]));
    let cursor = state.cdiCoverageStart && state.cdiCoverageStart <= start && state.cdiCoverageEnd
      ? state.cdiCoverageEnd : start;
    while (cursor <= today) {
      const yearEnd = `${cursor.slice(0, 4)}-12-31`;
      const end = yearEnd < today ? yearEnd : today;
      const response = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${encodeURIComponent(apiDate(cursor))}&dataFinal=${encodeURIComponent(apiDate(end))}`, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`CDI HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("Resposta CDI inválida");
      data.forEach(item => {
        const date = String(item.data).split("/").reverse().join("-");
        const value = Number(String(item.valor).replace(",", "."));
        if (!validDateInput(date) || !Number.isFinite(value) || value < 0) throw new Error("Taxa CDI inválida");
        if (date >= cursor && date <= end) rates.set(date, { date, value });
      });
      cursor = shiftDay(end);
    }
    if (investmentState !== state) return;
    state.cdiRates = [...rates.values()].sort((a, b) => a.date.localeCompare(b.date));
    state.cdiCoverageStart = state.cdiCoverageStart && state.cdiCoverageStart < start ? state.cdiCoverageStart : start;
    state.cdiCoverageEnd = today;
    state.cdiLastSync = new Date().toISOString();
    saveAll();
    renderInvestmentGroups();
  } catch (error) {
    fixedIncomeCdiError = "Não foi possível atualizar o CDI. Estimativas usam somente o histórico salvo; tente Atualizar CDI novamente.";
  } finally {
    fixedIncomeCdiBusy = false;
    renderFixedIncomeCdiStatus();
  }
}

function investmentMovementTotals(assetId = null, ignoredMovementId = "") {
  return investmentState.movements
    .filter(item => (!assetId || item.assetId === assetId) && item.id !== ignoredMovementId)
    .reduce((totals, item) => {
      totals[item.type] = (totals[item.type] || 0) + Number(item.value || 0);
      return totals;
    }, { contribution: 0, withdrawal: 0, purchase: 0, sale: 0 });
}

function movementBalanceEffect(movement) {
  const value = Number(movement.value || 0);
  return movement.type === "contribution" || movement.type === "purchase" ? value : -value;
}

function investmentSummary(assetId = null, ignoredMovementId = "") {
  const totals = investmentMovementTotals(assetId, ignoredMovementId);
  const entries = totals.contribution + totals.purchase;
  const exits = totals.withdrawal + totals.sale;
  return { ...totals, entries, exits, balance: entries - exits, current: entries - exits, netContributed: entries - exits };
}

function investmentMovementsForMonth(month, type = null) {
  return investmentState.movements
    .filter(item => item.date.slice(0, 7) === month && (!type || item.type === type))
    .reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function investmentEntriesForMonth(month) {
  return investmentState.movements
    .filter(item => item.date.slice(0, 7) === month && ["contribution", "purchase"].includes(item.type))
    .reduce((sum, item) => sum + Number(item.value || 0), 0);
}

function renderInvestments() {
  document.querySelectorAll("[data-investment-initial-date]").forEach(input => {
    if (!input.value) input.value = todayInput();
  });
  renderInvestmentGroups();
  renderFixedIncomeCdiStatus();
  void syncFixedIncomeCdi();
}

function renderInvestmentSelects() {
  const movementValue = $("movementInvestment").value;
  const filterValue = $("movementAssetFilter").value;
  const options = investmentState.assets
    .map(asset => `<option value="${escapeHTML(asset.id)}">${escapeHTML(asset.name)} · ${investmentTypes[asset.type].label}</option>`)
    .join("");
  $("movementInvestment").innerHTML = options || '<option value="">Cadastre um investimento primeiro</option>';
  $("movementInvestment").value = investmentAssetById(movementValue) ? movementValue : (investmentState.assets[0]?.id || "");
  $("movementAssetFilter").innerHTML = `<option value="">Todos</option>${options}`;
  $("movementAssetFilter").value = investmentAssetById(filterValue) ? filterValue : "";
  $("movementForm").querySelector('button[type="submit"]').disabled = !investmentState.assets.length;
}

function renderInvestmentGroups() {
  const groups = {
    treasury: { listId: "investmentTreasuryList", totalId: "investmentTreasuryTotal" },
    fixed_income: { listId: "investmentFixedIncomeList", totalId: "investmentFixedIncomeTotal" },
    stocks: { listId: "investmentStocksList", totalId: "investmentStocksTotal" }
  };
  Object.entries(groups).forEach(([type, config]) => {
    const assets = investmentState.assets.filter(asset => asset.type === type);
    const total = assets.reduce((sum, asset) => sum + investmentSummary(asset.id).balance, 0);
    $(config.totalId).textContent = money(total);
    $(config.listId).innerHTML = assets.length ? assets.map(asset => {
      const summary = investmentSummary(asset.id);
      const movements = investmentState.movements
        .filter(item => item.assetId === asset.id)
        .sort((a, b) => b.date.localeCompare(a.date));
      const defaultMovementType = asset.type === "stocks" ? "purchase" : "contribution";
      const estimate = estimateFixedIncomeCdi(asset);
      return `<article class="investment-asset-card">
        <div class="investment-asset-main">
          <div><strong>${escapeHTML(asset.name)}</strong><span class="muted">${escapeHTML(asset.institution)}</span></div>
          <strong class="investment-asset-balance">${money(summary.balance)}</strong>
        </div>
        <div class="investment-asset-totals">
          <span>Entradas: ${money(summary.entries)}</span>
          <span>Saídas: ${money(summary.exits)}</span>
        </div>
        ${asset.type === "treasury" ? `<div class="investment-asset-totals">
          <span>Vencimento: ${asset.maturityDate ? formatDateBR(asset.maturityDate) : "Não informado"}</span>
          <span>Taxa contratada: ${escapeHTML(asset.rate || "Não informada")}</span>
        </div>` : ""}
        ${asset.type === "fixed_income" ? `<div class="investment-asset-totals">
          <span>Taxa do CDI: ${asset.cdiPercentage != null ? `${Number(asset.cdiPercentage).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do CDI` : "Não informada"}</span>
          <span>Vencimento: ${asset.maturityDate ? formatDateBR(asset.maturityDate) : "Não informado"}</span>
          <span>Saldo de aportes e resgates: ${money(summary.balance)}</span>
          <span>Rendimento bruto estimado: ${estimate ? money(estimate.income) : "Aguardando taxa e histórico CDI"}</span>
          <span>Saldo bruto estimado: ${estimate ? money(estimate.balance) : "Indisponível"}</span>
          ${estimate?.lastRateDate ? `<span>CDI considerado até ${formatDateBR(estimate.lastRateDate)}</span>` : ""}
        </div>` : ""}
        <div class="actions">
          <button class="btn secondary small" type="button" onclick="editInvestment('${escapeHTML(asset.id)}')">Editar</button>
          <button class="btn danger small" type="button" onclick="deleteInvestment('${escapeHTML(asset.id)}')">Excluir</button>
        </div>
        <details class="investment-movement-panel">
          <summary>Registrar movimentação</summary>
          <form class="investment-inline-movement" data-investment-movement-form="${escapeHTML(asset.id)}">
            <input type="hidden" data-movement-id />
            <div class="field"><label>Data</label><input data-movement-date required type="date" value="${todayInput()}" /></div>
            <div class="field"><label>Tipo</label><select data-movement-type required>
              <option value="contribution"${defaultMovementType === "contribution" ? " selected" : ""}>Aporte</option>
              <option value="withdrawal">Resgate</option>
              <option value="purchase"${defaultMovementType === "purchase" ? " selected" : ""}>Compra</option>
              <option value="sale">Venda</option>
            </select></div>
            <div class="field"><label>Valor</label><input data-movement-value required type="number" min="0.01" step="0.01" /></div>
            <div class="field"><label>Observação</label><input data-movement-note maxlength="100" placeholder="Opcional" /></div>
            <div class="actions"><button class="btn" type="submit">Salvar movimentação</button><button class="btn secondary" type="button" data-clear-inline-movement="${escapeHTML(asset.id)}">Limpar</button></div>
          </form>
        </details>
        <details class="investment-history-panel">
          <summary>Histórico (${movements.length})</summary>
          <div class="investment-movement-list">${movements.map(movement => `
            <div class="investment-movement-item">
              <span>${formatDateBR(movement.date)}</span>
              <span class="status movement-${movement.type}">${movementTypes[movement.type]}</span>
              <strong>${money(movement.value)}</strong>
              <span class="muted">${escapeHTML(movement.note || "—")}</span>
              <div class="actions"><button class="btn secondary small" type="button" onclick="editInvestmentMovement('${escapeHTML(movement.id)}')">Editar</button><button class="btn danger small" type="button" onclick="deleteInvestmentMovement('${escapeHTML(movement.id)}')">Excluir</button></div>
            </div>`).join("") || '<p class="muted">Nenhuma movimentação registrada.</p>'}</div>
        </details>
      </article>`;
    }).join("") : '<p class="muted investment-group-empty">Nenhum investimento cadastrado.</p>';
  });
}

function handleInvestmentGridSubmit(event) {
  event.preventDefault();
  const investmentForm = event.target.closest("[data-investment-category-form]");
  if (investmentForm) saveCategoryInvestment(investmentForm);
  const movementForm = event.target.closest("[data-investment-movement-form]");
  if (movementForm) saveInlineInvestmentMovement(movementForm);
}

function handleInvestmentGridClick(event) {
  const clearInvestment = event.target.closest("[data-clear-investment-form]");
  if (clearInvestment) resetCategoryInvestmentForm(clearInvestment.dataset.clearInvestmentForm);
  const clearMovement = event.target.closest("[data-clear-inline-movement]");
  if (clearMovement) resetInlineMovementForm(clearMovement.dataset.clearInlineMovement);
}

function saveCategoryInvestment(form) {
  const type = form.dataset.investmentCategoryForm;
  const id = form.querySelector("[data-investment-id]").value || uid();
  const index = investmentState.assets.findIndex(asset => asset.id === id);
  const isNew = index < 0;
  const asset = {
    id,
    name: form.querySelector("[data-investment-name]").value.trim(),
    type,
    institution: form.querySelector("[data-investment-institution]").value.trim(),
    ...(type === "fixed_income" ? {
      maturityDate: form.querySelector("[data-investment-maturity-date]").value,
      cdiPercentage: form.querySelector("[data-investment-cdi-percentage]").value === ""
        ? null : Number(form.querySelector("[data-investment-cdi-percentage]").value)
    } : {}),
    ...(type === "treasury" ? {
      maturityDate: form.querySelector("[data-investment-maturity-date]").value,
      rate: form.querySelector("[data-investment-rate]").value.trim()
    } : {})
  };
  if (isNew) investmentState.assets.push(asset);
  else investmentState.assets[index] = asset;
  const initialValue = Number(form.querySelector("[data-investment-initial]").value || 0);
  if (isNew && initialValue > 0) {
    investmentState.movements.push({
      id: uid(), assetId: id,
      date: form.querySelector("[data-investment-initial-date]").value || todayInput(),
      type: type === "stocks" ? "purchase" : "contribution",
      value: initialValue,
      note: type === "stocks" ? "Compra inicial" : "Aporte inicial"
    });
  }
  resetCategoryInvestmentForm(type);
  renderAll();
  toast(isNew ? "Investimento cadastrado." : "Investimento atualizado.");
}

function resetCategoryInvestmentForm(type) {
  const form = document.querySelector(`[data-investment-category-form="${type}"]`);
  if (!form) return;
  form.reset();
  form.querySelector("[data-investment-id]").value = "";
  form.querySelector("[data-investment-initial]").disabled = false;
  form.querySelector("[data-investment-initial-date]").disabled = false;
  form.querySelector("[data-investment-initial-date]").value = todayInput();
  form.querySelector('button[type="submit"]').textContent = "Salvar";
}

function saveInlineInvestmentMovement(form) {
  const assetId = form.dataset.investmentMovementForm;
  const id = form.querySelector("[data-movement-id]").value || uid();
  const movement = {
    id, assetId,
    date: form.querySelector("[data-movement-date]").value,
    type: form.querySelector("[data-movement-type]").value,
    value: Number(form.querySelector("[data-movement-value]").value),
    note: form.querySelector("[data-movement-note]").value.trim()
  };
  const balanceWithoutEditedMovement = investmentSummary(assetId, id).balance;
  if (balanceWithoutEditedMovement + movementBalanceEffect(movement) < 0) {
    toast("A saída não pode ser maior que o saldo deste investimento.", "error");
    return;
  }
  const index = investmentState.movements.findIndex(item => item.id === id);
  if (index >= 0) investmentState.movements[index] = movement;
  else investmentState.movements.push(movement);
  renderAll();
  toast("Movimentação salva. O saldo foi recalculado.");
}

function resetInlineMovementForm(assetId) {
  const form = document.querySelector(`[data-investment-movement-form="${assetId}"]`);
  if (!form) return;
  form.reset();
  form.querySelector("[data-movement-id]").value = "";
  form.querySelector("[data-movement-date]").value = todayInput();
  form.querySelector("[data-movement-type]").value = investmentAssetById(assetId)?.type === "stocks" ? "purchase" : "contribution";
  form.querySelector('button[type="submit"]').textContent = "Salvar movimentação";
}

function saveInvestment(event) {
  event.preventDefault();
  const id = $("investmentId").value || uid();
  const index = investmentState.assets.findIndex(asset => asset.id === id);
  const isNew = index < 0;
  const asset = {
    id,
    name: $("investmentName").value.trim(),
    type: investmentTypes[$("investmentType").value] ? $("investmentType").value : "fixed_income",
    institution: $("investmentInstitution").value.trim()
  };
  if (isNew) investmentState.assets.push(asset);
  else investmentState.assets[index] = asset;

  const initialValue = Number($("investmentInitialContribution").value || 0);
  if (isNew && initialValue > 0) {
    investmentState.movements.push({
      id: uid(),
      assetId: id,
      date: $("investmentInitialDate").value || todayInput(),
      type: asset.type === "stocks" ? "purchase" : "contribution",
      value: initialValue,
      note: asset.type === "stocks" ? "Compra inicial" : "Aporte inicial"
    });
  }
  resetInvestmentForm();
  renderAll();
  toast(isNew ? "Investimento cadastrado." : "Investimento atualizado.");
}

function editInvestment(id) {
  const asset = investmentAssetById(id);
  if (!asset) return;
  const form = document.querySelector(`[data-investment-category-form="${asset.type}"]`);
  if (!form) return;
  form.querySelector("[data-investment-id]").value = asset.id;
  form.querySelector("[data-investment-name]").value = asset.name;
  form.querySelector("[data-investment-institution]").value = asset.institution;
  if (asset.type === "fixed_income") {
    form.querySelector("[data-investment-maturity-date]").value = asset.maturityDate || "";
    form.querySelector("[data-investment-cdi-percentage]").value = asset.cdiPercentage ?? "";
  }
  if (asset.type === "treasury") {
    form.querySelector("[data-investment-maturity-date]").value = asset.maturityDate || "";
    form.querySelector("[data-investment-rate]").value = asset.rate || "";
  }
  form.querySelector("[data-investment-initial]").value = "";
  form.querySelector("[data-investment-initial]").disabled = true;
  form.querySelector("[data-investment-initial-date]").disabled = true;
  form.querySelector('button[type="submit"]').textContent = "Atualizar";
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.querySelector("[data-investment-name]").focus();
}

function deleteInvestment(id) {
  const asset = investmentAssetById(id);
  if (!asset) return;
  confirmAction("Excluir investimento", `O investimento ${asset.name} e todas as suas movimentações serão apagados.`, () => {
    investmentState.assets = investmentState.assets.filter(item => item.id !== id);
    investmentState.movements = investmentState.movements.filter(item => item.assetId !== id);
    resetCategoryInvestmentForm(asset.type);
    renderAll();
    toast("Investimento excluído.");
  });
}

function resetInvestmentForm() {
  $("investmentForm").reset();
  $("investmentId").value = "";
  $("investmentType").value = "treasury";
  $("investmentInitialContribution").disabled = false;
  $("investmentInitialDate").disabled = false;
  $("investmentInitialDate").value = todayInput();
  $("investmentFormTitle").textContent = "Novo investimento";
}

function startInvestmentMovement(assetId) {
  resetMovementForm();
  $("movementInvestment").value = assetId;
  $("movementValue").focus();
  $("movementForm").scrollIntoView({ behavior: "smooth", block: "center" });
}

function saveInvestmentMovement(event) {
  event.preventDefault();
  const assetId = $("movementInvestment").value;
  if (!investmentAssetById(assetId)) {
    toast("Cadastre um investimento antes da movimentação.", "error");
    return;
  }
  const id = $("movementId").value || uid();
  const previousMovement = investmentState.movements.find(item => item.id === id);
  const movement = {
    id,
    assetId,
    date: $("movementDate").value,
    type: movementTypes[$("movementType").value] ? $("movementType").value : "contribution",
    value: Number($("movementValue").value),
    note: $("movementNote").value.trim()
  };
  if (previousMovement && previousMovement.assetId !== assetId && investmentSummary(previousMovement.assetId, id).balance < 0) {
    toast("A alteração deixaria o investimento anterior com saldo negativo.", "error");
    return;
  }
  const balanceWithoutEditedMovement = investmentSummary(assetId, id).balance;
  if (balanceWithoutEditedMovement + movementBalanceEffect(movement) < 0) {
    toast("A saída não pode ser maior que o saldo deste investimento.", "error");
    return;
  }
  const index = investmentState.movements.findIndex(item => item.id === id);
  if (index >= 0) investmentState.movements[index] = movement;
  else investmentState.movements.push(movement);
  resetMovementForm();
  renderAll();
  toast("Movimentação salva. O saldo foi recalculado.");
}

function renderMovementHistory() {
  const month = $("movementMonthFilter").value;
  const assetId = $("movementAssetFilter").value;
  const movements = [...investmentState.movements]
    .filter(item => (!month || item.date.slice(0, 7) === month) && (!assetId || item.assetId === assetId))
    .sort((a, b) => b.date.localeCompare(a.date));
  $("movementTable").innerHTML = movements.map(item => {
    const asset = investmentAssetById(item.assetId);
    return `<tr>
      <td>${formatDateBR(item.date)}</td>
      <td>${escapeHTML(asset?.name || "Investimento removido")}</td>
      <td><span class="status movement-${item.type}">${movementTypes[item.type] || "Movimentação"}</span></td>
      <td><strong>${money(item.value)}</strong></td>
      <td>${escapeHTML(item.note || "—")}</td>
      <td><div class="actions">
        <button class="btn secondary small" onclick="editInvestmentMovement('${escapeHTML(item.id)}')">Editar</button>
        <button class="btn danger small" onclick="deleteInvestmentMovement('${escapeHTML(item.id)}')">Excluir</button>
      </div></td>
    </tr>`;
  }).join("") || '<tr><td colspan="6" class="muted">Nenhuma movimentação encontrada.</td></tr>';
}

function editInvestmentMovement(id) {
  const movement = investmentState.movements.find(item => item.id === id);
  if (!movement) return;
  const form = [...document.querySelectorAll("[data-investment-movement-form]")]
    .find(item => item.dataset.investmentMovementForm === movement.assetId);
  if (!form) return;
  form.closest("details").open = true;
  form.querySelector("[data-movement-id]").value = movement.id;
  form.querySelector("[data-movement-date]").value = movement.date;
  form.querySelector("[data-movement-type]").value = movement.type;
  form.querySelector("[data-movement-value]").value = movement.value;
  form.querySelector("[data-movement-note]").value = movement.note;
  form.querySelector('button[type="submit"]').textContent = "Atualizar movimentação";
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  form.querySelector("[data-movement-value]").focus();
}

function deleteInvestmentMovement(id) {
  const movement = investmentState.movements.find(item => item.id === id);
  if (!movement) return;
  confirmAction("Excluir movimentação", "O registro será removido e o saldo será recalculado.", () => {
    investmentState.movements = investmentState.movements.filter(item => item.id !== id);
    renderAll();
    toast("Movimentação excluída.");
  });
}

function resetMovementForm() {
  $("movementForm").reset();
  $("movementId").value = "";
  $("movementDate").value = todayInput();
  $("movementType").value = "contribution";
  $("movementFormTitle").textContent = "Nova movimentação";
  renderInvestmentSelects();
}

function clearMovementFilters() {
  $("movementMonthFilter").value = "";
  $("movementAssetFilter").value = "";
  renderMovementHistory();
}

function renderInvestmentCharts() {}

function exportInvestmentBackup() {
  const backup = { version: 1, exportedAt: new Date().toISOString(), investments: investmentState };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `backup-investimentos-${todayInput()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  toast("Backup de investimentos exportado.");
}

function importInvestmentBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const data = parsed?.investments || parsed;
      if (!Array.isArray(data?.assets) || !Array.isArray(data?.movements)) throw new Error("Formato inválido");
      confirmAction("Importar backup", "Os investimentos atuais serão substituídos pelos dados deste arquivo.", () => {
        investmentState = normalizeInvestmentState(data);
        resetInvestmentForm();
        resetMovementForm();
        renderAll();
        toast("Backup importado com sucesso.");
      });
    } catch {
      toast("O arquivo selecionado não é um backup válido.", "error");
    }
  };
  reader.readAsText(file);
}

// Escreve o valor ao lado de cada barra do gráfico de categorias.
const barValueLabels = {
  id: "barValueLabels",
  afterDatasetsDraw(chart, args, options) {
    const { ctx } = chart;
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textBaseline = "middle";
    chart.getDatasetMeta(0).data.forEach((bar, index) => {
      ctx.fillText(money(chart.data.datasets[0].data[index]), bar.x + 8, bar.y);
    });
    ctx.restore();
  }
};

function renderCharts() {
  if (!window.Chart) return;

  const categoryItems = expensesByCategory().sort((a, b) => b.spent - a.spent);
  const canvas = $("categoryChart");
  const box = canvas.parentElement;

  if (categoryChart) categoryChart.destroy();
  categoryChart = null;

  box.hidden = !categoryItems.length;
  $("categoryChartEmpty").hidden = categoryItems.length > 0;
  if (!categoryItems.length) return;

  const styles = getComputedStyle($("dashboard"));
  const color = name => styles.getPropertyValue(name).trim();
  const values = categoryItems.map(item => money(item.spent));
  const longestValue = Math.max(...values.map(value => value.length));
  const maxLabel = innerWidth <= 760 ? 15 : 24;

  box.style.height = `${categoryItems.length * 34 + 8}px`;
  canvas.setAttribute("aria-label", `Gastos por categoria: ${categoryItems.map((item, index) => `${item.name}, ${values[index]}`).join("; ")}`);

  const chart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: categoryItems.map(item => `${item.icon} ${item.name}`),
      datasets: [{
        data: categoryItems.map(item => item.spent),
        backgroundColor: color("--primary"),
        barThickness: 12
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { right: longestValue * 7.5 + 12 } },
      interaction: { mode: "index", axis: "y", intersect: false },
      scales: {
        x: { display: false, beginAtZero: true },
        y: {
          grid: { display: false },
          border: { color: color("--border") },
          ticks: {
            autoSkip: false,
            color: color("--text"),
            font: { family: "Archivo, Arial, sans-serif", size: 13 },
            callback(value) {
              const label = Array.from(this.getLabelForValue(value));
              return label.length > maxLabel ? `${label.slice(0, maxLabel - 1).join("")}…` : label.join("");
            }
          }
        }
      },
      plugins: {
        legend: { display: false },
        barValueLabels: { color: color("--text"), font: "600 13px Archivo, Arial, sans-serif" },
        tooltip: {
          displayColors: false,
          cornerRadius: 0,
          backgroundColor: color("--text"),
          titleColor: color("--bg"),
          bodyColor: color("--bg"),
          titleFont: { family: "Archivo, Arial, sans-serif", size: 13 },
          bodyFont: { family: "Archivo, Arial, sans-serif", size: 13 },
          callbacks: { label: context => money(context.raw) }
        }
      }
    },
    plugins: [barValueLabels]
  });
  categoryChart = chart;

  // O canvas não se redesenha sozinho quando a fonte termina de carregar.
  if (document.fonts?.status === "loading") {
    document.fonts.ready.then(() => { if (categoryChart === chart) chart.update(); });
  }
}

function toggleTheme() {
  document.body.classList.toggle("dark");
  localStorage.setItem(STORAGE.theme, document.body.classList.contains("dark") ? "dark" : "light");
  renderCharts();
  renderInvestmentCharts();
  saveAll();
}

function confirmAction(title, text, callback) {
  pendingConfirm = callback;
  $("modalTitle").textContent = title;
  $("modalText").textContent = text;
  $("confirmModal").classList.add("active");
}

function closeModal() {
  pendingConfirm = null;
  $("confirmModal").classList.remove("active");
}

async function closeMonth() {
  try {
    buildPDFReport();
    if (!window.jspdf || !window.html2canvas) {
      toast("Bibliotecas de PDF não carregaram. Verifique a internet.", "error");
      return;
    }

    const report = $("pdfReport");
    const canvas = await html2canvas(report, { scale: 2, backgroundColor: "#ffffff" });
    const imgData = canvas.toDataURL("image/png");
    const pdf = new window.jspdf.jsPDF("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgHeight = (canvas.height * pageWidth) / canvas.width;
    let position = 0;
    let remaining = imgHeight;

    pdf.addImage(imgData, "PNG", 0, position, pageWidth, imgHeight);
    remaining -= pageHeight;

    while (remaining > 0) {
      position -= pageHeight;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 0, position, pageWidth, imgHeight);
      remaining -= pageHeight;
    }

    await pdf.save(`relatorio-financeiro-${activeMonthKey || currentMonthKey()}.pdf`, { returnPromise: true });
    state = emptyState();
    activeMonthKey = currentMonthKey();
    saveUserCache(buildAppPayload(), true);
    renderAll();
    await saveRemoteNow();
    toast("PDF exportado e dados mensais apagados.");
  } catch (error) {
    console.error(error);
    toast("Não foi possível gerar o PDF.", "error");
  }
}

function buildPDFReport() {
  const t = totals();
  const categoryRows = expensesByCategory();
  const houseRows = houseResultRows();
  const houseExpensesRows = houseExpenseReportRows();

  $("pdfReport").innerHTML = `
    <h1>Relatório financeiro · ${monthName()}</h1>
    <p>Gerado em ${new Date().toLocaleDateString("pt-BR")}</p>

    <h2>Resumo geral</h2>
    <table>
      <tr><th>Receitas</th><th>Despesas fixas</th><th>Despesas variáveis</th><th>Total despesas</th><th>Saldo</th></tr>
      <tr><td>${money(t.income)}</td><td>${money(t.fixed)}</td><td>${money(t.variable)}</td><td>${money(t.expense)}</td><td>${money(t.balance)}</td></tr>
    </table>

    <h2>Entradas</h2>
    ${reportTable(state.incomes)}

    <h2>Despesas fixas</h2>
    ${reportTable(state.fixedExpenses, true)}

    <h2>Despesas variáveis</h2>
    ${reportTable(state.variableExpenses, true)}

    <h2>Supermercado</h2>
    ${supermarketReportTable()}

    <h2>Registro menstrual</h2>
    ${menstrualReportTable()}

    <h2>Lista de tarefas</h2>
    ${taskReportTable()}

    <h2>Trabalho</h2>
    <table>
      <tr><th>Referência</th><th>Horas extras</th><th>Última atualização</th></tr>
      <tr><td>Saldo no encerramento do mês</td><td>${formatHours(workState.overtimeHours)} h</td><td>${workState.overtimeUpdatedAt ? new Date(workState.overtimeUpdatedAt).toLocaleDateString("pt-BR") : "—"}</td></tr>
    </table>

    <h2>Investimentos</h2>
    <table>
      <tr><th>Tipo</th><th>Total pelas movimentações</th><th>Aportes e compras</th><th>Resgates e vendas</th></tr>
      ${Object.entries(investmentTypes).map(([type, config]) => {
        const assetIds = new Set(investmentState.assets.filter(asset => asset.type === type).map(asset => asset.id));
        const movements = investmentState.movements.filter(item => assetIds.has(item.assetId));
        const entries = movements.filter(item => ["contribution", "purchase"].includes(item.type)).reduce((sum, item) => sum + Number(item.value || 0), 0);
        const exits = movements.filter(item => ["withdrawal", "sale"].includes(item.type)).reduce((sum, item) => sum + Number(item.value || 0), 0);
        return `<tr><td>${config.label}</td><td>${money(entries - exits)}</td><td>${money(entries)}</td><td>${money(exits)}</td></tr>`;
      }).join("")}
    </table>

    <h2>Gastos por categoria</h2>
    <table>
      <tr><th>Categoria</th><th>Valor</th></tr>
      ${categoryRows.map(item => `<tr><td>${item.icon} ${escapeHTML(item.name)}</td><td>${money(item.spent)}</td></tr>`).join("") || `<tr><td colspan="2">Sem despesas.</td></tr>`}
    </table>

    <h2>Despesas da casa</h2>
    <table>
      <tr><th>Despesa</th><th>Valor</th></tr>
      ${houseExpensesRows.map(item => `<tr><td>${item.name}</td><td>${money(item.value)}</td></tr>`).join("")}
      <tr><th>Total</th><th>${money(sumHouseExpenses(state.houseExpenses))}</th></tr>
    </table>

    <h2>Rateio proporcional da casa</h2>
    <table>
      <tr><th>Pessoa</th><th>Percentual</th><th>Valor</th></tr>
      ${houseRows.map(item => `<tr><td>${escapeHTML(item.name)}</td><td>${Math.round(item.ratio * 100)}%</td><td>${money(item.value)}</td></tr>`).join("")}
    </table>
  `;
}

function houseExpenseReportRows() {
  const expenses = state.houseExpenses || emptyState().houseExpenses;
  return [
    { name: "Aluguel", value: expenses.rent },
    { name: "Condomínio", value: expenses.condo },
    { name: "Gás", value: expenses.gas },
    { name: "Energia", value: expenses.energy },
    { name: "Internet", value: expenses.internet }
  ];
}

function menstrualReportTable() {
  const symptomLabels = Object.fromEntries(menstrualSymptoms.map(symptom => [symptom.value, symptom.label]));
  const records = [...state.menstrualRecords].sort((a, b) => a.date.localeCompare(b.date));

  return `<table>
    <tr><th>Data</th><th>Sintomas registrados</th></tr>
    ${records.map(item => {
      const date = new Date(`${item.date}T00:00:00`).toLocaleDateString("pt-BR");
      const symptoms = item.symptoms.map(symptom => symptomLabels[symptom]).filter(Boolean).join(", ") || "Nenhum sintoma";
      return `<tr><td>${date}</td><td>${symptoms}</td></tr>`;
    }).join("") || '<tr><td colspan="2">Nenhum dia de menstruação registrado.</td></tr>'}
    <tr><th>Total de dias registrados</th><th>${records.length}</th></tr>
  </table>`;
}

function taskReportTable() {
  const tasks = [...state.tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return `<table>
    <tr><th>Tarefa</th><th>Status</th><th>Criação</th><th>Prazo</th><th>Conclusão</th></tr>
    ${tasks.map(task => `<tr>
      <td>${escapeHTML(task.title)}</td>
      <td>${taskStatuses[task.status]}${isTaskOverdue(task) ? " · Atrasada" : ""}</td>
      <td>${formatDateBR(task.createdAt)}</td>
      <td>${task.dueDate ? formatDateBR(task.dueDate) : "Sem prazo"}</td>
      <td>${task.completedAt ? formatDateBR(task.completedAt) : "—"}</td>
    </tr>`).join("") || '<tr><td colspan="5">Nenhuma tarefa cadastrada.</td></tr>'}
  </table>`;
}

function reportTable(list, includePaid = false) {
  return `<table>
    <tr><th>Nome</th><th>Categoria</th><th>Valor</th>${includePaid ? "<th>Data de inserção</th><th>Pago</th>" : ""}</tr>
    ${list.map(item => `<tr><td>${escapeHTML(item.name)}</td><td>${escapeHTML(categoryById(item.categoryId).name)}</td><td>${money(item.value)}</td>${includePaid ? `<td>${formatDateBR(item.createdAt)}</td><td>${item.paid ? "Sim" : "Não"}</td>` : ""}</tr>`).join("") || `<tr><td colspan="${includePaid ? 5 : 3}">Sem registros.</td></tr>`}
    <tr><th colspan="2">Total</th><th>${money(sumList(list))}</th>${includePaid ? "<th></th><th></th>" : ""}</tr>
  </table>`;
}

function supermarketReportTable() {
  const list = state.supermarketExpenses || [];
  const shoppingItems = state.supermarketItems || [];
  return `<table>
    <tr><th>Valor</th><th>Forma de pagamento</th></tr>
    ${list.map(item => `<tr><td>${money(item.value)}</td><td>${labelSupermarketPayment(item.payment)}</td></tr>`).join("") || `<tr><td colspan="2">Sem registros.</td></tr>`}
    <tr><th>Total</th><th>${money(sumSupermarketExpenses())}</th></tr>
  </table>
  <h3>Lista de compras</h3>
  <ul class="supermarket-report-list">
    ${shoppingItems.map(item => `<li>${item.checked ? "☑" : "☐"} ${escapeHTML(item.text)}</li>`).join("") || "<li>Sem itens.</li>"}
  </ul>`;
}

function toast(message, type = "success") {
  const item = document.createElement("div");
  item.textContent = message;
  item.style.borderLeftColor = type === "error" ? "var(--danger)" : "var(--primary)";
  $("toast").appendChild(item);
  setTimeout(() => item.remove(), 3200);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

window.editItem = editItem;
window.deleteItem = deleteItem;
window.editCategory = editCategory;
window.deleteCategory = deleteCategory;
window.togglePaid = togglePaid;
window.editSupermarketExpense = editSupermarketExpense;
window.deleteSupermarketExpense = deleteSupermarketExpense;
window.editInvestment = editInvestment;
window.deleteInvestment = deleteInvestment;
window.startInvestmentMovement = startInvestmentMovement;
window.editInvestmentMovement = editInvestmentMovement;
window.deleteInvestmentMovement = deleteInvestmentMovement;

init().catch(error => {
  console.error(error);
  setAuthMessage("Não foi possível iniciar o aplicativo.", "error");
});
