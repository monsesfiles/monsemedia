/* Owner-facing presentation only. No requests, saved data or private figures in source. */
(() => {
  'use strict';
  const plan = document.getElementById('studioVehiclePlan');
  const workspace = document.getElementById('workspace');
  if (!workspace || !plan) return;
  const el = id => document.getElementById(id);
  const estimate = 22974;
  const usd = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD', maximumFractionDigits:0 });
  const budget = el('vehicleComparisonBudget');
  const result = el('vehicleComparisonResult');
  const tabs = [...plan.querySelectorAll('[data-vehicle-view]')];
  const signedIn = () => !workspace.hidden && !plan.closest('[hidden],.ops-inactive,.studio-ux-inactive');
  function compare() {
    const amount = budget.valueAsNumber;
    if (!Number.isInteger(amount) || amount < 0 || amount > 999999) {
      result.textContent = 'Enter a budget to compare the listed price.';
      return;
    }
    const difference = estimate - amount;
    result.textContent = difference > 0 ? usd.format(difference)+' over your budget, before tax and fees.' :
      difference < 0 ? usd.format(-difference)+' below your budget, before tax and fees.' :
      'Matches your budget before tax and fees.';
  }
  function switchView(jeep) {
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String((tab.dataset.vehicleView === 'jeep') === jeep)));
    el('vehicleHeroLabel').textContent = jeep ? 'Your current car' : 'Your next car';
    el('vehicleHeroName').textContent = jeep ? 'Jeep Cherokee' : '2023 Toyota Camry SE';
    el('vehicleHeroTag').textContent = jeep ? 'Current vehicle' : 'Goal vehicle';
    el('vehicleHeroNote').textContent = jeep ? 'Illustration · see Jeep prep below' : 'Black illustrated · options not verified';
    el('vehicleHeroArt').hidden = jeep;
    el('vehicleJeepArt').hidden = !jeep;
  }
  function comparisonLink() {
    if (!signedIn() || workspace.dataset.studioFinanceView !== 'vehicle') return;
    const match = /^#vehicle-budget=(\d{1,6})$/.exec(location.hash);
    if (!match) return;
    budget.value = match[1];
    compare();
    history.replaceState(null, '', location.pathname + location.search + '#studioVehiclePlan');
    plan.scrollIntoView({block:'start',behavior:'instant'});
  }
  const detail = el('studioPersonalScenarios');
  function openExisting() {
    if (workspace.hidden || workspace.dataset.opsSection !== 'personal' || location.hash !== '#studioVehicleScenario' || !detail) return;
    detail.open = true;
    const scenario = el('studioVehicleScenario');
    if (scenario) requestAnimationFrame(() => { if (!workspace.hidden && workspace.dataset.opsSection === 'personal') scenario.scrollIntoView({block:'start',behavior:'instant'}); });
  }
  plan.addEventListener('click', event => {
    if (!signedIn()) return;
    const view = event.target.closest('[data-vehicle-view]')?.dataset.vehicleView;
    if (view) switchView(view === 'jeep');
    if (event.target.closest('[data-vehicle-link="savings"]')) document.querySelector('[data-studio-finance-tab="savings"]')?.click();
  });
  budget.addEventListener('input', () => { if (signedIn()) compare(); });
  addEventListener('hashchange', () => { comparisonLink(); openExisting(); });
  new MutationObserver(() => {
    if (workspace.hidden) { budget.value = ''; compare(); switchView(false); return; }
    comparisonLink(); openExisting();
  }).observe(workspace, {attributes:true,attributeFilter:['hidden','data-ops-section','data-studio-finance-view']});
  const content = el('financeContent');
  if (content) new MutationObserver(comparisonLink).observe(content, {attributes:true,attributeFilter:['hidden']});
  comparisonLink(); openExisting();
})();
