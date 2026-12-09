const siteUrlInput = document.getElementById('siteUrl');
const statusBox = document.getElementById('statusBox');
const queueBar = document.getElementById('queueBar');
const queueText = document.getElementById('queueText');
const clearQueueBtn = document.getElementById('clearQueueBtn');
const addPageBtn = document.getElementById('addPageBtn');
const syncBtn = document.getElementById('syncBtn');
const copyBtn = document.getElementById('copyBtn');

let currentRows = [];
let queuedRows = [];

function mergeUniqueRows(a, b) {
  const map = new Map();
  for (const r of [...a, ...b]) {
    if (r?.orderNo) map.set(r.orderNo, r);
  }
  return [...map.values()];
}

function renderQueueBanner() {
  if (queuedRows.length > 0) {
    queueBar.style.display = 'flex';
    queueText.textContent = `Queued across pages: ${queuedRows.length} order(s)`;
  } else {
    queueBar.style.display = 'none';
  }
  const combined = mergeUniqueRows(queuedRows, currentRows);
  syncBtn.textContent =
    combined.length > 0 ? `Open & Sync (${combined.length})` : 'Open & Sync';
  syncBtn.disabled = combined.length === 0;
  copyBtn.disabled = combined.length === 0;
}

chrome.storage?.local?.get(['omsSiteUrl', 'slaQueueRows'], (res) => {
  if (res?.omsSiteUrl) siteUrlInput.value = res.omsSiteUrl;
  if (Array.isArray(res?.slaQueueRows)) {
    queuedRows = res.slaQueueRows;
    renderQueueBanner();
  }
});

siteUrlInput.addEventListener('change', () => {
  const val = siteUrlInput.value.trim().replace(/\/+$/, '');
  if (val) chrome.storage?.local?.set({ omsSiteUrl: val });
});

clearQueueBtn.addEventListener('click', () => {
  queuedRows = [];
  chrome.storage?.local?.set({ slaQueueRows: [] });
  renderQueueBanner();
});

function scrapeVisibleMeeshoRows() {
  const rows = [];
  const seen = new Set();

  const candidateRows = Array.from(
    document.querySelectorAll('table tbody tr, [role="row"]'),
  );

  const dateRe =
    /\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:,?\s*\d{4})?|\d{2}[./-]\d{2}[./-]\d{4}|Today|Tomorrow)\b/i;

  for (const el of candidateRows) {
    const raw = (el.innerText || '').trim();
    if (!raw) continue;

    const collapsed = raw.replace(
      /\b(\d{8,15})[ \t]*[\r\n]+[ \t]*(\d{4,12}_\d+)\b/g,
      '$1$2',
    );
    const subMatch = collapsed.match(/\b(\d{14,24}_\d+)\b/);
    if (!subMatch) continue;

    const orderNo = subMatch[1];
    if (seen.has(orderNo)) continue;

    const dateMatch = collapsed.match(dateRe);
    const isCancelled = /\bcancel(?:led|ed)?\b/i.test(collapsed);
    if (!dateMatch && !isCancelled) continue;

    seen.add(orderNo);
    rows.push({
      orderNo,
      slaDate: dateMatch ? dateMatch[1] : '',
      orderStatus: isCancelled ? 'CANCELLED' : '',
    });
  }

  return { rows };
}

async function init() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https:\/\/supplier\.meesho\.com/i.test(tab.url || '')) {
      statusBox.textContent =
        'Switch to supplier.meesho.com Ready-to-Ship tab (or sync queued pages).';
      renderQueueBanner();
      return;
    }

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeVisibleMeeshoRows,
    });

    currentRows = result?.rows || [];
    if (!currentRows.length) {
      statusBox.textContent =
        'No visible Sub-order IDs + Dispatch Dates found on this page.';
      renderQueueBanner();
      return;
    }

    const counts = new Map();
    for (const r of currentRows) {
      const k = r.slaDate || r.orderStatus || 'Other';
      counts.set(k, (counts.get(k) || 0) + 1);
    }

    statusBox.innerHTML = '';
    const title = document.createElement('div');
    title.innerHTML = `<strong>This page: ${currentRows.length} order(s)</strong>`;
    statusBox.appendChild(title);

    const chips = document.createElement('div');
    chips.className = 'chips';
    for (const [label, cnt] of counts.entries()) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = `${label}: ${cnt}`;
      chips.appendChild(chip);
    }
    statusBox.appendChild(chips);

    addPageBtn.disabled = false;
    renderQueueBanner();
  } catch (err) {
    statusBox.textContent = `Could not read tab: ${err.message}`;
    renderQueueBanner();
  }
}

addPageBtn.addEventListener('click', () => {
  if (!currentRows.length) return;
  queuedRows = mergeUniqueRows(queuedRows, currentRows);
  chrome.storage?.local?.set({ slaQueueRows: queuedRows });
  addPageBtn.textContent = 'Added!';
  setTimeout(() => {
    addPageBtn.textContent = '+ Add Page';
  }, 1200);
  renderQueueBanner();
});

syncBtn.addEventListener('click', () => {
  const combined = mergeUniqueRows(queuedRows, currentRows);
  if (!combined.length) return;
  const payload = { type: 'meesho_sla_v1', storeName: '', rows: combined };
  const baseUrl =
    siteUrlInput.value.trim().replace(/\/+$/, '') || 'https://meesho-system.netlify.app';
  queuedRows = [];
  chrome.storage?.local?.set({ omsSiteUrl: baseUrl, slaQueueRows: [] });
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  chrome.tabs.create({ url: `${baseUrl}/#sla_sync=${encoded}` });
});

copyBtn.addEventListener('click', async () => {
  const combined = mergeUniqueRows(queuedRows, currentRows);
  if (!combined.length) return;
  const payload = { type: 'meesho_sla_v1', storeName: '', rows: combined };
  await navigator.clipboard.writeText(JSON.stringify(payload));
  copyBtn.textContent = 'Copied!';
  setTimeout(() => {
    copyBtn.textContent = 'Copy';
  }, 1500);
});

init();
