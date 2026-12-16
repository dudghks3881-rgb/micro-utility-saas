/**
 * 수익화 CTA 링크 상수 (실제 노션/엑셀 상품 페이지 또는 제휴 링크로 교체하세요)
 */
const CTA_LINK = "https://litt.ly/dudghks38811_?utm_source=margin_calc&utm_medium=web&utm_campaign=seller_tool";

const STORAGE_KEYS = {
  HISTORY: "seller_margin_calc_history_v1",
  THEME: "seller_margin_calc_theme_v1"
};

const MAX_HISTORY_ITEMS = 5;

const DEFAULT_STATE = {
  mode: "forward", // "forward" | "reverse"
  costPrice: 10000,
  sellingPrice: 22900,
  targetMargin: 25,
  platform: "smartstore",
  feeRate: 5.5,
  shippingCost: 3000,
  adCost: 1500,
  returnRate: 3,
  taxType: "general" // "general" | "simplified"
};

const PLATFORM_LABELS = {
  smartstore: "스마트스토어",
  coupang: "쿠팡",
  openmarket: "오픈마켓",
  custom: "직접 입력"
};

const dom = {
  themeToggle: document.getElementById("theme-toggle"),
  modeForwardBtn: document.getElementById("mode-forward"),
  modeReverseBtn: document.getElementById("mode-reverse"),
  groupSellingPrice: document.getElementById("group-selling-price"),
  groupTargetMargin: document.getElementById("group-target-margin"),
  costPrice: document.getElementById("cost-price"),
  sellingPrice: document.getElementById("selling-price"),
  targetMargin: document.getElementById("target-margin"),
  feeRate: document.getElementById("fee-rate"),
  shippingCost: document.getElementById("shipping-cost"),
  adCost: document.getElementById("ad-cost"),
  returnRate: document.getElementById("return-rate"),
  presetButtons: document.querySelectorAll(".preset-btn"),
  taxRadios: document.querySelectorAll('input[name="tax-type"]'),
  statusBadge: document.getElementById("status-badge"),
  reverseBanner: document.getElementById("reverse-price-banner"),
  recommendedPrice: document.getElementById("recommended-price"),
  cardProfit: document.getElementById("card-profit"),
  cardMargin: document.getElementById("card-margin"),
  resNetProfit: document.getElementById("res-net-profit"),
  resProfitSub: document.getElementById("res-profit-sub"),
  resMarginRate: document.getElementById("res-margin-rate"),
  resRoas: document.getElementById("res-roas"),
  resSettlement: document.getElementById("res-settlement"),
  detailPrice: document.getElementById("detail-price"),
  detailFeeRate: document.getElementById("detail-fee-rate"),
  detailFee: document.getElementById("detail-fee"),
  detailBaseCost: document.getElementById("detail-base-cost"),
  detailAdCost: document.getElementById("detail-ad-cost"),
  detailTaxLabel: document.getElementById("detail-tax-label"),
  detailVat: document.getElementById("detail-vat"),
  detailReturnLoss: document.getElementById("detail-return-loss"),
  detailScaleProfit: document.getElementById("detail-scale-profit"),
  lossWarning: document.getElementById("loss-warning"),
  copyResultBtn: document.getElementById("copy-result-btn"),
  resetBtn: document.getElementById("reset-btn"),
  copyFeedback: document.getElementById("copy-feedback"),
  ctaDownloadLink: document.getElementById("cta-download-link"),
  historyList: document.getElementById("history-list"),
  clearHistoryBtn: document.getElementById("clear-history-btn")
};

let state = { ...DEFAULT_STATE };
let lastResult = null;
let historyDebounceTimer = null;

function safeStorageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 오프라인/프라이빗 모드 등 저장소 제한 시 무시
  }
}

function toNonNegativeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatWon(value) {
  if (!Number.isFinite(value)) return "계산 불가";
  return `${Math.round(value).toLocaleString("ko-KR")}원`;
}

function formatPercent(value, digits = 1) {
  if (!Number.isFinite(value)) return "-";
  return `${value.toFixed(digits)}%`;
}

/**
 * 판매가 기준 순이익/부가세/ROAS 정산 계산
 */
function calculateForwardMetrics(price, params) {
  const cost = params.costPrice;
  const shipping = params.shippingCost;
  const ad = params.adCost;
  const returnRate = Math.min(Math.max(params.returnRate || 0, 0), 100);
  const returnLoss = (returnRate / 100) * (shipping * 2 + cost * 0.15);
  const feeRatio = Math.min(Math.max(params.feeRate, 0), 99.9) / 100;

  const fee = price * feeRatio;
  const settlement = price - fee;

  let vat = 0;
  let vatBeforeAd = 0;

  if (params.taxType === "general") {
    // 일반과세자: 매출부가세(판매가/11) - 매입부가세((원가+택배비+광고비+반품충당금+수수료)/11)
    const taxableBase = price - (cost + shipping + ad + returnLoss + fee);
    vat = Math.max(0, taxableBase / 11);

    const taxableBaseBeforeAd = price - (cost + shipping + returnLoss + fee);
    vatBeforeAd = Math.max(0, taxableBaseBeforeAd / 11);
  } else {
    // 간이과세자: 소매업 기준 매출의 1.5%
    vat = price * 0.015;
    vatBeforeAd = vat;
  }

  const netProfit = settlement - cost - shipping - ad - returnLoss - vat;
  const scale100Profit = netProfit * 100;
  const marginRate = price > 0 ? (netProfit / price) * 100 : 0;

  // 손익분기 ROAS = (판매가 / 광고비 제외 순이익) * 100
  const profitBeforeAd = settlement - cost - shipping - returnLoss - vatBeforeAd;
  const breakEvenRoas = profitBeforeAd > 0 && price > 0 ? (price / profitBeforeAd) * 100 : Infinity;

  return {
    price,
    fee,
    settlement,
    vat,
    returnLoss,
    netProfit,
    scale100Profit,
    marginRate,
    breakEvenRoas,
    isPossible: true
  };
}

/**
 * 목표 순마진율(%) 기준 권장 판매가 역산
 */
function calculateReversePrice(params) {
  const returnRate = Math.min(Math.max(params.returnRate || 0, 0), 100);
  const returnLoss = (returnRate / 100) * (params.shippingCost * 2 + params.costPrice * 0.15);
  const fixedCost = params.costPrice + params.shippingCost + params.adCost + returnLoss;
  const f = Math.min(Math.max(params.feeRate, 0), 99.9) / 100;
  const m = Math.min(Math.max(params.targetMargin, 0), 99.9) / 100;

  let rawPrice = 0;
  if (params.taxType === "general") {
    const denominator = (10 / 11) * (1 - f) - m;
    if (denominator <= 0) {
      return { isPossible: false };
    }
    rawPrice = ((10 / 11) * fixedCost) / denominator;
  } else {
    const denominator = 1 - f - 0.015 - m;
    if (denominator <= 0) {
      return { isPossible: false };
    }
    rawPrice = fixedCost / denominator;
  }

  // 실무 판매가 단위에 맞춰 10원 단위 올림
  const recommended = Math.max(0, Math.ceil(rawPrice / 10) * 10);
  const metrics = calculateForwardMetrics(recommended, params);
  return { ...metrics, isPossible: true };
}

function updateUI(result) {
  lastResult = result;

  const isReverse = state.mode === "reverse";
  dom.reverseBanner.classList.toggle("hidden", !isReverse);

  if (!result.isPossible) {
    dom.recommendedPrice.textContent = "달성 불가 (수수료+목표마진 초과)";
    dom.resNetProfit.textContent = "-";
    dom.resMarginRate.textContent = "-";
    dom.resRoas.textContent = "-";
    dom.resSettlement.textContent = "-";
    dom.detailPrice.textContent = "-";
    dom.detailFee.textContent = "-";
    dom.detailVat.textContent = "-";
    dom.detailReturnLoss.textContent = "-";
    dom.detailScaleProfit.textContent = "-";
    dom.statusBadge.textContent = "계산 불가";
    dom.statusBadge.className = "status-badge is-loss";
    dom.cardProfit.className = "kpi-card is-loss";
    dom.cardMargin.className = "kpi-card is-loss";
    dom.lossWarning.classList.remove("hidden");
    dom.lossWarning.innerHTML =
      "⚠️ <strong>역산 불가:</strong> 마켓 수수료율과 목표 마진율의 합이 너무 높아 판매가를 산출할 수 없습니다. 목표 마진율을 낮춰주세요.";
    return;
  }

  if (isReverse) {
    dom.recommendedPrice.textContent = formatWon(result.price);
  }

  const isLoss = result.netProfit < 0;

  dom.resNetProfit.textContent = formatWon(result.netProfit);
  dom.resProfitSub.textContent = `100건 판매 시 ${formatWon(result.scale100Profit)}`;
  dom.resMarginRate.textContent = formatPercent(result.marginRate, 1);
  dom.resRoas.textContent = Number.isFinite(result.breakEvenRoas)
    ? `${Math.round(result.breakEvenRoas).toLocaleString("ko-KR")}%`
    : "달성 불가";
  dom.resSettlement.textContent = formatWon(result.settlement);

  dom.detailPrice.textContent = formatWon(result.price);
  dom.detailFeeRate.textContent = state.feeRate.toFixed(1).replace(/\.0$/, "");
  dom.detailFee.textContent = formatWon(result.fee);
  dom.detailBaseCost.textContent = formatWon(state.costPrice + state.shippingCost);
  dom.detailAdCost.textContent = formatWon(state.adCost);
  dom.detailTaxLabel.textContent = state.taxType === "general" ? "일반과세자" : "간이과세자";
  dom.detailVat.textContent = formatWon(result.vat);
  dom.detailReturnLoss.textContent = formatWon(result.returnLoss);
  dom.detailScaleProfit.textContent = formatWon(result.scale100Profit);

  dom.statusBadge.textContent = isLoss ? "적자 구간" : "흑자 구간";
  dom.statusBadge.className = `status-badge ${isLoss ? "is-loss" : "is-profit"}`;
  dom.cardProfit.className = `kpi-card ${isLoss ? "is-loss" : "is-profit"}`;
  dom.cardMargin.className = `kpi-card ${isLoss ? "is-loss" : "is-profit"}`;

  if (isLoss) {
    dom.lossWarning.classList.remove("hidden");
    dom.lossWarning.innerHTML =
      "⚠️ <strong>적자 경고:</strong> 현재 조건에서는 판매할수록 손실이 발생합니다. 판매가를 올리거나 원가·광고비를 절감하세요.";
  } else {
    dom.lossWarning.classList.add("hidden");
  }
}

function recalculate(shouldScheduleHistory = true) {
  const result =
    state.mode === "reverse"
      ? calculateReversePrice(state)
      : calculateForwardMetrics(state.sellingPrice, state);

  updateUI(result);

  if (shouldScheduleHistory && result.isPossible && result.price > 0) {
    clearTimeout(historyDebounceTimer);
    historyDebounceTimer = setTimeout(() => {
      saveHistoryEntry(result);
    }, 900);
  }
}

function getHistory() {
  const raw = safeStorageGet(STORAGE_KEYS.HISTORY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistoryEntry(result) {
  const history = getHistory();
  const entry = {
    id: Date.now(),
    state: { ...state },
    price: Math.round(result.price),
    netProfit: Math.round(result.netProfit),
    marginRate: Number(result.marginRate.toFixed(1))
  };

  // 직전 기록과 주요 수치가 동일하면 중복 저장 방지
  if (history.length > 0) {
    const latest = history[0];
    const sameInputs =
      latest.state.mode === entry.state.mode &&
      latest.state.costPrice === entry.state.costPrice &&
      latest.state.sellingPrice === entry.state.sellingPrice &&
      latest.state.targetMargin === entry.state.targetMargin &&
      latest.state.feeRate === entry.state.feeRate &&
      latest.state.shippingCost === entry.state.shippingCost &&
      latest.state.adCost === entry.state.adCost &&
      latest.state.returnRate === entry.state.returnRate &&
      latest.state.taxType === entry.state.taxType;

    if (sameInputs) return;
  }

  const next = [entry, ...history].slice(0, MAX_HISTORY_ITEMS);
  safeStorageSet(STORAGE_KEYS.HISTORY, JSON.stringify(next));
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  if (history.length === 0) {
    dom.historyList.innerHTML =
      '<p class="history-empty">아직 저장된 계산 기록이 없습니다. 값을 입력하면 자동으로 기록됩니다.</p>';
    return;
  }

  dom.historyList.innerHTML = history
    .map((item, index) => {
      const s = item.state;
      const platformName = PLATFORM_LABELS[s.platform] || "직접 입력";
      const taxName = s.taxType === "general" ? "일반" : "간이";
      const modeName = s.mode === "reverse" ? "역산" : "정산";
      const isLoss = item.netProfit < 0;

      return `
        <div class="history-item" data-history-index="${index}" role="button" tabindex="0" title="클릭하여 이 조건 불러오기">
          <div class="history-meta">
            <span class="history-title">[${modeName}] ${platformName} (${s.feeRate}%) · 판매가 ${formatWon(item.price)}</span>
            <span class="history-sub">원가 ${formatWon(s.costPrice)} · 택배 ${formatWon(s.shippingCost)} · 광고 ${formatWon(s.adCost)} · 반품 ${s.returnRate || 0}% · ${taxName}과세</span>
          </div>
          <div class="history-result ${isLoss ? "is-loss" : "is-profit"}">
            ${formatWon(item.netProfit)} (${formatPercent(item.marginRate, 1)})
          </div>
        </div>
      `;
    })
    .join("");
}

function syncFormFromState() {
  const isReverse = state.mode === "reverse";
  dom.modeForwardBtn.classList.toggle("active", !isReverse);
  dom.modeForwardBtn.setAttribute("aria-selected", String(!isReverse));
  dom.modeReverseBtn.classList.toggle("active", isReverse);
  dom.modeReverseBtn.setAttribute("aria-selected", String(isReverse));

  dom.groupSellingPrice.classList.toggle("hidden", isReverse);
  dom.groupTargetMargin.classList.toggle("hidden", !isReverse);

  dom.costPrice.value = state.costPrice;
  dom.sellingPrice.value = state.sellingPrice;
  dom.targetMargin.value = state.targetMargin;
  dom.feeRate.value = state.feeRate;
  dom.shippingCost.value = state.shippingCost;
  dom.adCost.value = state.adCost;
  dom.returnRate.value = state.returnRate;

  dom.presetButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.platform === state.platform);
  });

  dom.taxRadios.forEach((radio) => {
    radio.checked = radio.value === state.taxType;
  });
}

function buildCopyText() {
  if (!lastResult || !lastResult.isPossible) {
    return "계산 결과가 유효하지 않습니다.";
  }

  const platformName = PLATFORM_LABELS[state.platform] || "직접 입력";
  const taxName = state.taxType === "general" ? "일반과세자" : "간이과세자";
  const roasText = Number.isFinite(lastResult.breakEvenRoas)
    ? `${Math.round(lastResult.breakEvenRoas).toLocaleString("ko-KR")}%`
    : "달성 불가";

  return [
    `[셀러 마진 계산 결과 - ${platformName}]`,
    `• 판매가: ${formatWon(lastResult.price)}`,
    `• 매입 원가: ${formatWon(state.costPrice)}`,
    `• 포장·택배비: ${formatWon(state.shippingCost)}`,
    `• 건당 광고비: ${formatWon(state.adCost)}`,
    `• 반품 손실 충당(${state.returnRate || 0}%): ${formatWon(lastResult.returnLoss)}`,
    `• 마켓 수수료(${state.feeRate}%): ${formatWon(lastResult.fee)}`,
    `• 예상 부가세(${taxName}): ${formatWon(lastResult.vat)}`,
    `-------------------------`,
    `✅ 정산 예정 금액: ${formatWon(lastResult.settlement)}`,
    `✅ 건당 순이익: ${formatWon(lastResult.netProfit)} (${formatPercent(lastResult.marginRate, 1)})`,
    `✅ 100건 판매 순이익: ${formatWon(lastResult.scale100Profit)}`,
    `✅ 손익분기 ROAS: ${roasText}`
  ].join("\n");
}

function copyResultToClipboard() {
  const text = buildCopyText();

  const showFeedback = (msg) => {
    dom.copyFeedback.textContent = msg;
    setTimeout(() => {
      dom.copyFeedback.textContent = "";
    }, 2200);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showFeedback("계산 결과가 클립보드에 복사되었습니다!"))
      .catch(() => fallbackCopy(text, showFeedback));
  } else {
    fallbackCopy(text, showFeedback);
  }
}

function fallbackCopy(text, showFeedback) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
    showFeedback("계산 결과가 클립보드에 복사되었습니다!");
  } catch {
    showFeedback("복사에 실패했습니다. 브라우저 권한을 확인해주세요.");
  }
  document.body.removeChild(textarea);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const icon = dom.themeToggle.querySelector(".theme-icon");
  const label = dom.themeToggle.querySelector(".theme-label");
  if (theme === "dark") {
    icon.textContent = "☀️";
    label.textContent = "라이트 모드";
  } else {
    icon.textContent = "🌙";
    label.textContent = "다크 모드";
  }
  safeStorageSet(STORAGE_KEYS.THEME, theme);
}

function initTheme() {
  const saved = safeStorageGet(STORAGE_KEYS.THEME);
  if (saved === "dark" || saved === "light") {
    applyTheme(saved);
    return;
  }
  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light");
}

function bindEvents() {
  dom.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  [dom.modeForwardBtn, dom.modeReverseBtn].forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      syncFormFromState();
      recalculate();
    });
  });

  const bindNumberInput = (element, key) => {
    element.addEventListener("input", (e) => {
      state[key] = toNonNegativeNumber(e.target.value);
      recalculate();
    });
  };

  bindNumberInput(dom.costPrice, "costPrice");
  bindNumberInput(dom.sellingPrice, "sellingPrice");
  bindNumberInput(dom.targetMargin, "targetMargin");
  bindNumberInput(dom.shippingCost, "shippingCost");
  bindNumberInput(dom.adCost, "adCost");
  bindNumberInput(dom.returnRate, "returnRate");

  dom.feeRate.addEventListener("input", (e) => {
    state.feeRate = toNonNegativeNumber(e.target.value);
    state.platform = "custom";
    dom.presetButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.platform === "custom");
    });
    recalculate();
  });

  dom.presetButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.platform = btn.dataset.platform;
      if (btn.dataset.fee !== "") {
        state.feeRate = Number(btn.dataset.fee);
        dom.feeRate.value = state.feeRate;
      } else {
        dom.feeRate.focus();
      }
      dom.presetButtons.forEach((b) => b.classList.toggle("active", b === btn));
      recalculate();
    });
  });

  dom.taxRadios.forEach((radio) => {
    radio.addEventListener("change", (e) => {
      if (e.target.checked) {
        state.taxType = e.target.value;
        recalculate();
      }
    });
  });

  dom.copyResultBtn.addEventListener("click", copyResultToClipboard);

  dom.resetBtn.addEventListener("click", () => {
    state = { ...DEFAULT_STATE };
    syncFormFromState();
    recalculate(false);
  });

  dom.clearHistoryBtn.addEventListener("click", () => {
    safeStorageSet(STORAGE_KEYS.HISTORY, JSON.stringify([]));
    renderHistory();
  });

  const restoreHistoryItem = (itemEl) => {
    const index = Number(itemEl.dataset.historyIndex);
    const history = getHistory();
    if (history[index]) {
      state = { ...DEFAULT_STATE, ...history[index].state };
      syncFormFromState();
      recalculate(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  dom.historyList.addEventListener("click", (e) => {
    const itemEl = e.target.closest("[data-history-index]");
    if (!itemEl) return;
    restoreHistoryItem(itemEl);
  });

  dom.historyList.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const itemEl = e.target.closest("[data-history-index]");
    if (!itemEl) return;
    e.preventDefault();
    restoreHistoryItem(itemEl);
  });
}

function init() {
  dom.ctaDownloadLink.href = CTA_LINK;
  initTheme();
  syncFormFromState();
  bindEvents();
  recalculate(false);
  renderHistory();
}

init();
