const moneyFormatter = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

const financeTransactionsKey = 'rapiLaundryFinanceTransactions';
const apiEndpoint = '/api';
let databaseSyncAvailable = false;
async function sendDatabaseAction(action, data = {}) {
  const response = await fetch(apiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Database request failed.');
  return result;
}
async function syncDatabase() {
  try {
    const response = await fetch(apiEndpoint, { cache: 'no-store' });
    if (!response.ok) throw new Error('API unavailable');
    const data = await response.json();
    if (!Array.isArray(data.transactions) || !Array.isArray(data.customers)) throw new Error('Invalid API response');
    localStorage.setItem(financeTransactionsKey, JSON.stringify(data.transactions));
    localStorage.setItem('rapiLaundrySetrikaCustomers', JSON.stringify(data.customers));
    databaseSyncAvailable = true;
    refreshDashboardData();
    renderCustomerDirectory();
    renderCustomerSuggestions();
    return true;
  } catch {
    databaseSyncAvailable = false;
    const note = document.querySelector('.finance-demo-note');
    if (note) note.textContent = 'Database belum tersambung; data lokal browser tetap ditampilkan.';
    return false;
  }
}

const refreshDataButton = document.getElementById('refresh-data-button');
if (refreshDataButton) {
  refreshDataButton.addEventListener('click', async () => {
    if (refreshDataButton.disabled) return;
    const label = refreshDataButton.querySelector('[data-refresh-label]');
    refreshDataButton.disabled = true;
    refreshDataButton.classList.add('is-loading');
    if (label) label.textContent = 'Memuat...';
    const synced = await syncDatabase();
    if (label) label.textContent = synced ? 'Data Diperbarui' : 'Coba Lagi';
    window.setTimeout(() => {
      refreshDataButton.disabled = false;
      refreshDataButton.classList.remove('is-loading');
      if (label) label.textContent = 'Refresh Data';
    }, 1200);
  });
}

function readFinanceTransactions() {
  try {
    const transactions = JSON.parse(localStorage.getItem(financeTransactionsKey) || '[]');
    return Array.isArray(transactions) ? transactions.filter((transaction) => transaction && typeof transaction === 'object') : [];
  } catch {
    return [];
  }
}

function refreshFinanceSummary() {
  const todayElement = document.getElementById('today-period-date');
  if (!todayElement) return;

  const now = new Date();
  const today = getLocalDateString(now);
  todayElement.textContent = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(now);

  const allTransactions = readFinanceTransactions();
  const todayTransactions = allTransactions.filter((transaction) => transaction.date === today);
  const todayIncome = todayTransactions
    .filter((transaction) => transaction.type !== 'expense' && transaction.status === 'Lunas')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const todayExpense = todayTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const todayReceivable = todayTransactions
    .filter((transaction) => transaction.type !== 'expense' && transaction.status !== 'Lunas')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);

  const allPaidIncome = allTransactions
    .filter((transaction) => transaction.type !== 'expense' && transaction.status === 'Lunas')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const allExpenses = allTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const allReceivables = allTransactions
    .filter((transaction) => transaction.type !== 'expense' && transaction.status !== 'Lunas')
    .reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);

  const values = {
    'today-income': todayIncome,
    'today-expense': todayExpense,
    'today-profit': todayIncome - todayExpense,
    'today-receivable': todayReceivable,
    'current-cash-balance': allPaidIncome - allExpenses,
    'current-receivable': allReceivables,
  };
  Object.entries(values).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = moneyFormatter.format(value);
  });

  const recentDate = document.getElementById('recent-transactions-date');
  if (recentDate) recentDate.textContent = `Transaksi tanggal ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(now)}`;
  renderRecentTransactions(todayTransactions);
}

function renderRecentTransactions(transactions) {
  const list = document.getElementById('recent-transactions-list');
  if (!list) return;
  const recent = [...transactions]
    .sort((first, second) => String(second.createdAt || second.id || '').localeCompare(String(first.createdAt || first.id || '')))
    .slice(0, 5);

  if (!recent.length) {
    list.innerHTML = '<div class="recent-empty">Belum ada transaksi hari ini.</div>';
    return;
  }

  list.replaceChildren(...recent.map((transaction) => {
    const isExpense = transaction.type === 'expense';
    const row = document.createElement('article');
    row.className = `recent-transaction ${isExpense ? 'recent-expense' : 'recent-income'}`;
    const details = document.createElement('div');
    details.className = 'recent-transaction-details';
    const title = document.createElement('strong');
    title.textContent = isExpense ? transaction.category || 'Pengeluaran' : transaction.customer || 'Pemasukan';
    const description = document.createElement('small');
    description.textContent = isExpense
      ? transaction.notes || 'Pengeluaran operasional'
      : [transaction.quantity !== undefined ? `${transaction.quantity} ${transaction.unit || ''}`.trim() : '', transaction.status || 'Belum Bayar', transaction.method || ''].filter(Boolean).join(' · ');
    details.append(title, description);
    const amount = document.createElement('strong');
    amount.className = 'recent-transaction-amount';
    amount.textContent = `${isExpense ? '−' : '+'}${moneyFormatter.format(Number(transaction.amount) || 0)}`;
    row.append(details, amount);
    return row;
  }));
}

let activeReceiptId = null;
function buildReceiptText(transaction) {
  const date = transaction.date ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${transaction.date}T12:00:00`)) : '-';
  return [`RAPI LAUNDRY — Cabang Sudirman`, `STRUK PEMBAYARAN`, `Tanggal: ${date}`, `Pelanggan: ${transaction.customer || '-'}`, `Layanan: Setrika (${transaction.unit === 'kg' ? 'Berat' : 'Jumlah pakaian'})`, `Jumlah: ${transaction.quantity ?? '-'} ${transaction.unit || ''}`.trim(), `Harga satuan: ${moneyFormatter.format(Number(transaction.unitPrice) || 0)}`, `Total: ${moneyFormatter.format(Number(transaction.amount) || 0)}`, `Status: ${transaction.status || 'Belum Bayar'}`, `Metode bayar: ${transaction.method || '-'}`, `Terima kasih telah menggunakan layanan kami.`].join('\n');
}
function openReceipt(transactionId) {
  const transaction = readFinanceTransactions().find((item) => String(item.id) === String(transactionId) && item.type !== 'expense');
  if (!transaction) return;
  activeReceiptId = String(transaction.id);
  const paper = document.getElementById('receipt-paper');
  const modal = document.getElementById('receipt-modal');
  if (!paper || !modal) return;
  const text = buildReceiptText(transaction);
  paper.dataset.receiptText = text;
  const title = document.createElement('h2'); title.id = 'receipt-title'; title.textContent = 'Rapi Laundry';
  const branch = document.createElement('p'); branch.textContent = 'Cabang Sudirman';
  const divider = document.createElement('hr');
  const heading = document.createElement('strong'); heading.textContent = 'STRUK PEMBAYARAN';
  const details = document.createElement('pre'); details.textContent = text.slice(text.indexOf('Tanggal:'));
  paper.replaceChildren(title, branch, divider, heading, details);
  modal.hidden = false;
}
document.addEventListener('click', async (event) => {
  const receiptButton = event.target.closest('[data-receipt-id]');
  if (receiptButton) { openReceipt(receiptButton.dataset.receiptId); return; }
  if (event.target.closest('[data-close-receipt]')) { document.getElementById('receipt-modal').hidden = true; return; }
  const paper = document.getElementById('receipt-paper');
  if (event.target.closest('[data-print-receipt]')) window.print();
  if (event.target.closest('[data-share-receipt]') && activeReceiptId) window.open(`https://wa.me/?text=${encodeURIComponent(paper.dataset.receiptText || '')}`, '_blank', 'noopener');
  if (event.target.closest('[data-copy-receipt]') && paper) {
    try { await navigator.clipboard.writeText(paper.dataset.receiptText || ''); document.getElementById('receipt-toast').textContent = 'Teks struk berhasil disalin.'; }
    catch { document.getElementById('receipt-toast').textContent = 'Clipboard tidak tersedia pada browser ini.'; }
  }
});
function readCustomerNames() {
  try {
    const saved = JSON.parse(localStorage.getItem('rapiLaundrySetrikaCustomers') || '[]');
    if (Array.isArray(saved)) return [...new Set(saved.filter((name) => typeof name === 'string').map((name) => name.trim()).filter(Boolean))];
  } catch {
    // Ignore malformed local data and show an empty customer list.
  }
  return [];
}

function renderCustomerDirectory() {
  const list = document.getElementById('customer-list');
  const detail = document.getElementById('customer-detail');
  if (!list || !detail) return;
  const names = readCustomerNames();
  if (!names.length) {
    list.replaceChildren();
    detail.hidden = true;
    list.hidden = false;
    list.innerHTML = '<div class="history-empty">Belum ada pelanggan. Nama akan muncul setelah pemasukan disimpan.</div>';
    return;
  }

  list.hidden = false;
  detail.hidden = true;
  list.replaceChildren(...names.map((name) => {
    const item = document.createElement('article');
    item.className = 'customer-item';
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'customer-open';
    openButton.dataset.customerName = name;
    const avatar = document.createElement('span');
    avatar.className = 'customer-avatar';
    avatar.textContent = name.charAt(0).toLocaleUpperCase('id-ID');
    const label = document.createElement('strong');
    label.textContent = name;
    const hint = document.createElement('small');
    hint.textContent = 'Lihat riwayat transaksi →';
    const copy = document.createElement('span');
    copy.className = 'customer-item-copy';
    copy.append(label, hint);
    openButton.append(avatar, copy);
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'customer-delete';
    deleteButton.dataset.deleteCustomer = name;
    deleteButton.textContent = 'Hapus';
    deleteButton.setAttribute('aria-label', `Hapus pelanggan ${name}`);
    item.append(openButton, deleteButton);
    return item;
  }));
}

function renderCustomerTransactions(customerName) {
  const list = document.getElementById('customer-list');
  const detail = document.getElementById('customer-detail');
  if (!list || !detail) return;
  const normalizedName = customerName.trim().toLocaleLowerCase('id-ID');
  const transactions = readFinanceTransactions()
    .filter((transaction) => transaction.type !== 'expense' && String(transaction.customer || '').trim().toLocaleLowerCase('id-ID') === normalizedName)
    .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));

  list.hidden = true;
  detail.hidden = false;
  const header = document.createElement('div');
  header.className = 'customer-detail-header';
  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'customer-back-button';
  backButton.textContent = '← Kembali ke daftar pelanggan';
  backButton.addEventListener('click', renderCustomerDirectory);
  const title = document.createElement('h3');
  title.textContent = customerName;
  const subtitle = document.createElement('p');
  subtitle.textContent = `${transactions.length} transaksi pemasukan`;
  header.append(backButton, title, subtitle);
  detail.replaceChildren(header);

  if (!transactions.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'Belum ada transaksi pemasukan untuk pelanggan ini.';
    detail.append(empty);
    return;
  }

  const total = transactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const totalCard = document.createElement('div');
  totalCard.className = 'customer-total';
  totalCard.innerHTML = `<span>Total pemasukan</span><strong>${moneyFormatter.format(total)}</strong>`;
  detail.append(totalCard);

  const transactionList = document.createElement('div');
  transactionList.className = 'history-list customer-transactions';
  transactions.forEach((transaction) => {
    const row = document.createElement('article');
    row.className = 'history-item history-income';
    const description = document.createElement('div');
    description.className = 'history-details';
    const service = document.createElement('strong');
    service.textContent = `Order setrika · ${transaction.quantity ?? ''} ${transaction.unit || ''}`.trim();
    const meta = document.createElement('small');
    meta.textContent = [transaction.date, transaction.status || 'Belum Bayar', transaction.method].filter(Boolean).join(' · ');
    description.append(service, meta);
    const amount = document.createElement('strong');
    amount.className = 'history-amount';
    amount.textContent = `+${moneyFormatter.format(Number(transaction.amount) || 0)}`;
    const receiptButton = document.createElement('button'); receiptButton.type = 'button'; receiptButton.className = 'history-delete history-receipt'; receiptButton.dataset.receiptId = String(transaction.id); receiptButton.textContent = 'Struk';
    row.append(description, amount, receiptButton);
    transactionList.append(row);
  });
  detail.append(transactionList);
}

const customerListElement = document.getElementById('customer-list');
if (customerListElement) {
  customerListElement.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-delete-customer]');
    if (deleteButton) {
      const customerName = deleteButton.dataset.deleteCustomer;
      if (!window.confirm(`Hapus ${customerName} dari daftar pelanggan? Riwayat transaksinya tetap disimpan.`)) return;
      if (databaseSyncAvailable) {
        try { await sendDatabaseAction('delete_customer', { name: customerName }); }
        catch (error) { window.alert(`Pelanggan gagal dihapus dari database: ${error.message}`); return; }
      }
      const normalizedName = customerName.trim().toLocaleLowerCase('id-ID');
      const remainingNames = readCustomerNames().filter((name) => name.trim().toLocaleLowerCase('id-ID') !== normalizedName);
      try {
        localStorage.setItem('rapiLaundrySetrikaCustomers', JSON.stringify(remainingNames));
        renderCustomerDirectory();
      } catch {
        window.alert('Pelanggan tidak dapat dihapus. Periksa penyimpanan browser.');
      }
      return;
    }

    const customerButton = event.target.closest('[data-customer-name]');
    if (customerButton) renderCustomerTransactions(customerButton.dataset.customerName);
  });
}

const monthlyMonthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
let selectedMonthlyDay = 2;

function renderReceivables() {
  const list = document.getElementById('receivables-list');
  const totalElement = document.getElementById('receivables-total');
  const searchInput = document.getElementById('receivables-search');
  if (!list || !totalElement || !searchInput) return;

  const unpaid = readFinanceTransactions()
    .filter((transaction) => transaction.type !== 'expense' && transaction.status === 'Belum Bayar')
    .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')) || String(second.createdAt || '').localeCompare(String(first.createdAt || '')));
  const total = unpaid.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  totalElement.textContent = moneyFormatter.format(total);

  const query = searchInput.value.trim().toLocaleLowerCase('id-ID');
  const filtered = unpaid.filter((transaction) => String(transaction.customer || '').toLocaleLowerCase('id-ID').includes(query));
  if (!filtered.length) {
    list.innerHTML = `<div class="history-empty">${unpaid.length ? 'Tidak ada piutang yang cocok dengan pencarian.' : 'Semua transaksi sudah lunas, belum ada piutang.'}</div>`;
    return;
  }

  list.replaceChildren(...filtered.map((transaction) => {
    const card = document.createElement('article');
    card.className = 'receivable-item';
    const details = document.createElement('div');
    details.className = 'receivable-item-details';
    const customer = document.createElement('strong');
    customer.className = 'receivable-customer';
    customer.textContent = transaction.customer || 'Pelanggan';
    const orderInfo = document.createElement('small');
    orderInfo.textContent = `${transaction.date || 'Tanggal tidak diketahui'} · ${transaction.quantity ?? ''} ${transaction.unit || ''}`.trim();
    const amount = document.createElement('strong');
    amount.className = 'receivable-item-amount';
    amount.textContent = moneyFormatter.format(Number(transaction.amount) || 0);
    details.append(customer, orderInfo, amount);

    const actions = document.createElement('div');
    actions.className = 'receivable-actions';
    const methodSelect = document.createElement('select');
    methodSelect.className = 'receivable-method';
    methodSelect.setAttribute('aria-label', `Metode pembayaran ${customer.textContent}`);
    methodSelect.innerHTML = '<option value="">Pilih metode pembayaran</option><option value="Tunai">Tunai</option><option value="Transfer/QRIS">Transfer/QRIS</option>';
    const settleButton = document.createElement('button');
    settleButton.type = 'button';
    settleButton.className = 'settle-receivable-button';
    settleButton.dataset.settleReceivable = String(transaction.id || '');
    settleButton.textContent = 'Tandai Lunas';
    actions.append(methodSelect, settleButton);
    card.append(details, actions);
    return card;
  }));
}

const receivablesSearchInput = document.getElementById('receivables-search');
if (receivablesSearchInput) receivablesSearchInput.addEventListener('input', renderReceivables);
const receivablesListElement = document.getElementById('receivables-list');
if (receivablesListElement) {
  receivablesListElement.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-settle-receivable]');
    if (!button) return;
    const transactionId = button.dataset.settleReceivable;
    const card = button.closest('.receivable-item');
    const method = card.querySelector('.receivable-method').value;
    if (!method) {
      window.alert('Pilih metode pembayaran terlebih dahulu.');
      card.querySelector('.receivable-method').focus();
      return;
    }
    const transaction = readFinanceTransactions().find((item) => String(item.id) === transactionId && item.type !== 'expense' && item.status === 'Belum Bayar');
    if (!transaction) {
      refreshDashboardData();
      return;
    }
    if (!window.confirm(`Tandai tagihan ${transaction.customer || 'pelanggan'} sebesar ${moneyFormatter.format(Number(transaction.amount) || 0)} sebagai lunas melalui ${method}?`)) return;

    try {
      const transactions = readFinanceTransactions();
      const target = transactions.find((item) => String(item.id) === transactionId);
      if (!target || target.status !== 'Belum Bayar') return;
      target.status = 'Lunas';
      target.method = method;
      target.paidAt = new Date().toISOString();
      if (databaseSyncAvailable) {
        try { await sendDatabaseAction('settle', { id: transactionId, method }); }
        catch (error) { window.alert(`Piutang gagal disimpan ke database: ${error.message}`); return; }
      }
      localStorage.setItem(financeTransactionsKey, JSON.stringify(transactions));
      refreshDashboardData();
      if (databaseSyncAvailable) syncDatabase();
    } catch {
      window.alert('Status piutang tidak dapat diperbarui. Periksa penyimpanan browser.');
    }
  });
}

function renderMonthlyHistory() {
  const monthSelect = document.getElementById('monthly-month-select');
  const calendar = document.getElementById('monthly-calendar');
  const detail = document.getElementById('monthly-selected-day');
  if (!monthSelect || !calendar || !detail) return;

  const yearSelect = document.getElementById('monthly-year-select');
  if (!yearSelect) return;
  const year = Number(yearSelect.value);
  const month = Number(monthSelect.value);
  const daysInMonth = new Date(year, month, 0).getDate();
  if (selectedMonthlyDay > daysInMonth) selectedMonthlyDay = daysInMonth;
  const transactions = readFinanceTransactions().filter((transaction) => {
    const parts = String(transaction.date || '').split('-').map(Number);
    return parts[0] === year && parts[1] === month;
  });
  const daysWithTransactions = new Set(transactions.map((transaction) => Number(String(transaction.date).split('-')[2])));

  calendar.replaceChildren(...Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `monthly-day-button${day === selectedMonthlyDay ? ' selected' : ''}${daysWithTransactions.has(day) ? ' has-transactions' : ''}`;
    button.textContent = String(day);
    button.setAttribute('aria-label', `${day} ${monthlyMonthNames[month - 1]} ${year}${daysWithTransactions.has(day) ? ', ada transaksi' : ''}`);
    button.setAttribute('aria-pressed', String(day === selectedMonthlyDay));
    button.addEventListener('click', () => {
      selectedMonthlyDay = day;
      renderMonthlyHistory();
    });
    return button;
  }));

  const dateString = `${year}-${String(month).padStart(2, '0')}-${String(selectedMonthlyDay).padStart(2, '0')}`;
  const dayTransactions = transactions.filter((transaction) => transaction.date === dateString);
  const incomeTransactions = dayTransactions.filter((transaction) => transaction.type !== 'expense');
  const expenseTransactions = dayTransactions.filter((transaction) => transaction.type === 'expense');
  const incomeTotal = incomeTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const expenseTotal = expenseTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);

  const heading = document.createElement('header');
  heading.className = 'monthly-day-detail-heading';
  const title = document.createElement('h3');
  title.textContent = `${selectedMonthlyDay} ${monthlyMonthNames[month - 1]} ${year}`;
  const subtitle = document.createElement('p');
  subtitle.textContent = dayTransactions.length ? `${dayTransactions.length} transaksi pada tanggal ini` : 'Belum ada data transaksi pada tanggal ini.';
  heading.append(title, subtitle);
  detail.replaceChildren(heading);

  function appendTransactionGroup(groupTitle, entries, total, isExpense) {
    const group = document.createElement('section');
    group.className = 'history-group monthly-detail-group';
    const groupHeading = document.createElement('div');
    groupHeading.className = 'history-group-heading';
    const label = document.createElement('h4');
    label.textContent = groupTitle;
    const sum = document.createElement('strong');
    sum.className = `monthly-total${isExpense ? ' expense-total' : ' income-total'}`;
    sum.textContent = moneyFormatter.format(total);
    groupHeading.append(label, sum);
    group.append(groupHeading);

    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = `Belum ada data ${isExpense ? 'pengeluaran' : 'pemasukan'} pada tanggal ini.`;
      group.append(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'history-list';
      entries.forEach((transaction) => {
        const row = document.createElement('article');
        row.className = `history-item ${isExpense ? 'history-expense' : 'history-income'}`;
        const details = document.createElement('div');
        details.className = 'history-details';
        const name = document.createElement('strong');
        name.textContent = isExpense ? transaction.category || 'Pengeluaran' : transaction.customer || 'Pemasukan';
        const description = document.createElement('small');
        description.textContent = isExpense
          ? transaction.notes || 'Pengeluaran operasional'
          : [transaction.quantity !== undefined ? `${transaction.quantity} ${transaction.unit || ''}`.trim() : '', transaction.status || 'Belum Bayar', transaction.method || ''].filter(Boolean).join(' · ');
        details.append(name, description);
        const amount = document.createElement('strong');
        amount.className = 'history-amount';
        amount.textContent = `${isExpense ? '−' : '+'}${moneyFormatter.format(Number(transaction.amount) || 0)}`;
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'history-delete';
        deleteButton.dataset.deleteTransaction = String(transaction.id || '');
        deleteButton.textContent = 'Hapus';
        const actions = document.createElement('div');
        actions.className = 'history-actions';
        actions.append(deleteButton);
        if (!isExpense) { const receiptButton = document.createElement('button'); receiptButton.type = 'button'; receiptButton.className = 'history-delete history-receipt'; receiptButton.dataset.receiptId = String(transaction.id); receiptButton.textContent = 'Struk'; actions.append(receiptButton); }
        row.append(details, amount, actions);
        list.append(row);
      });
      group.append(list);
    }
    detail.append(group);
  }

  appendTransactionGroup('Riwayat Pemasukan', incomeTransactions, incomeTotal, false);
  appendTransactionGroup('Riwayat Pengeluaran', expenseTransactions, expenseTotal, true);
}

const monthlyYearSelect = document.getElementById('monthly-year-select');
const monthlyMonthSelect = document.getElementById('monthly-month-select');
if (monthlyYearSelect && monthlyMonthSelect) {
  monthlyYearSelect.value = '2026';
  monthlyMonthSelect.value = '12';
  monthlyYearSelect.addEventListener('change', renderMonthlyHistory);
  monthlyMonthSelect.addEventListener('change', () => {
    selectedMonthlyDay = 1;
    renderMonthlyHistory();
  });
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function renderTransactionHistory() {
  const incomeHistoryList = document.getElementById('income-history-list');
  const expenseHistoryList = document.getElementById('expense-history-list');
  if (!incomeHistoryList || !expenseHistoryList) return;

  const today = getLocalDateString();
  const dateLabel = document.getElementById('daily-history-date');
  if (dateLabel) {
    dateLabel.textContent = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(new Date(`${today}T12:00:00`));
  }
  const todayTransactions = readFinanceTransactions().filter((transaction) => transaction.date === today);
  const incomeTransactions = todayTransactions.filter((transaction) => transaction.type !== 'expense');
  const expenseTransactions = todayTransactions.filter((transaction) => transaction.type === 'expense');
  const paidIncomeTransactions = incomeTransactions.filter((transaction) => transaction.status === 'Lunas');
  const incomeTotalElement = document.getElementById('daily-income-total');
  const expenseTotalElement = document.getElementById('daily-expense-total');
  if (incomeTotalElement) incomeTotalElement.textContent = moneyFormatter.format(paidIncomeTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0));
  if (expenseTotalElement) expenseTotalElement.textContent = moneyFormatter.format(expenseTransactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0));

  function renderGroup(historyList, entries, isExpense) {
    if (!entries.length) {
      historyList.innerHTML = `<div class="history-empty">Belum ada data ${isExpense ? 'pengeluaran' : 'pemasukan'}.</div>`;
      return;
    }

    historyList.replaceChildren(...entries.map((transaction) => {
    const item = document.createElement('article');
    item.className = `history-item ${isExpense ? 'history-expense' : 'history-income'}`;

    const details = document.createElement('div');
    details.className = 'history-details';
    const heading = document.createElement('strong');
    heading.textContent = isExpense ? transaction.category || 'Pengeluaran' : transaction.customer || 'Pemasukan';
    const description = document.createElement('small');
    const descriptionParts = [];
    if (isExpense) {
      if (transaction.notes) descriptionParts.push(transaction.notes);
    } else {
      descriptionParts.push(`${transaction.quantity ?? ''} ${transaction.unit || ''}`.trim());
      descriptionParts.push(transaction.status || 'Belum Bayar');
      if (transaction.method) descriptionParts.push(transaction.method);
    }
    description.textContent = descriptionParts.filter(Boolean).join(' · ');
    details.append(heading, description);

    const amount = document.createElement('strong');
    amount.className = 'history-amount';
    amount.textContent = `${isExpense ? '−' : '+'}${moneyFormatter.format(Number(transaction.amount) || 0)}`;

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'history-delete';
    removeButton.dataset.deleteTransaction = String(transaction.id || '');
    removeButton.textContent = 'Hapus';
    removeButton.setAttribute('aria-label', `Hapus transaksi ${heading.textContent}`);

      const actions = document.createElement('div');
      actions.className = 'history-actions';
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'history-delete history-edit';
      editButton.dataset.editTransaction = String(transaction.id || '');
      editButton.textContent = 'Edit';
      editButton.setAttribute('aria-label', `Edit transaksi ${heading.textContent}`);
      actions.append(editButton, removeButton);
      if (!isExpense) { const receiptButton = document.createElement('button'); receiptButton.type = 'button'; receiptButton.className = 'history-delete history-receipt'; receiptButton.dataset.receiptId = String(transaction.id); receiptButton.textContent = 'Struk'; actions.append(receiptButton); }
      item.append(details, amount, actions);
      return item;
    }));
  }

  renderGroup(incomeHistoryList, incomeTransactions, false);
  renderGroup(expenseHistoryList, expenseTransactions, true);
}

const editTransactionModal = document.getElementById('edit-transaction-modal');
const editTransactionForm = document.getElementById('edit-transaction-form');
const editTransactionMessage = document.getElementById('edit-transaction-message');
let editingTransactionId = null;
function closeTransactionEditor() { if (editTransactionModal) editTransactionModal.hidden = true; editingTransactionId = null; }
function openTransactionEditor(id) {
  const tx = readFinanceTransactions().find((item) => String(item.id) === String(id));
  if (!tx || !editTransactionModal || !editTransactionForm) return;
  editingTransactionId = String(tx.id);
  editTransactionMessage.textContent = '';
  const expense = tx.type === 'expense';
  editTransactionForm.innerHTML = `<label class="edit-field"><span>Tanggal</span><input name="date" type="date" required></label>${expense ? `<label class="edit-field"><span>Kategori</span><select name="category" required><option>Pewangi</option><option>Plastik</option><option>Listrik/Token</option><option>Peralatan</option><option>Lainnya</option></select></label><label class="edit-field"><span>Nominal (Rp)</span><input name="amount" type="number" min="1" step="1" required></label><label class="edit-field edit-field-wide"><span>Keterangan</span><input name="notes" type="text" maxlength="120"></label>` : `<label class="edit-field edit-field-wide"><span>Nama pelanggan</span><input name="customer" type="text" maxlength="120" required></label><label class="edit-field"><span>Jumlah / berat</span><input name="quantity" type="number" min="0.1" step="0.1" required></label><label class="edit-field"><span>Satuan</span><select name="unit"><option value="kg">kg</option><option value="pakaian">Pakaian</option></select></label><label class="edit-field"><span>Harga satuan (Rp)</span><input name="unitPrice" type="number" min="0" step="1" required></label><label class="edit-field"><span>Total harga</span><input name="amount" type="number" readonly></label><label class="edit-field"><span>Status pembayaran</span><select name="status"><option value="Lunas">Lunas</option><option value="Belum Bayar">Belum Bayar</option></select></label><label class="edit-field"><span>Metode pembayaran</span><select name="method"><option value="Tunai">Tunai</option><option value="Transfer/QRIS">Transfer/QRIS</option></select></label>`}<div class="edit-form-actions"><button class="edit-cancel-button" type="button" data-close-edit>Batal</button><button class="edit-save-button" type="submit">Simpan perubahan</button></div>`;
  const f = editTransactionForm.elements;
  f.date.value = tx.date || '';
  if (expense) { f.category.value = tx.category || 'Lainnya'; f.amount.value = Number(tx.amount) || 0; f.notes.value = tx.notes || ''; }
  else {
    f.customer.value = tx.customer || ''; f.quantity.value = Number(tx.quantity) || 0; f.unit.value = tx.unit || 'kg'; f.unitPrice.value = Number(tx.unitPrice) || 0; f.status.value = tx.status || 'Belum Bayar'; f.method.value = tx.method || 'Tunai';
    const total = () => { f.amount.value = Math.round((Number(f.quantity.value) || 0) * (Number(f.unitPrice.value) || 0)); };
    f.quantity.addEventListener('input', total); f.unitPrice.addEventListener('input', total); total();
  }
  editTransactionModal.hidden = false;
  editTransactionForm.querySelector('input').focus();
}
if (editTransactionModal) editTransactionModal.addEventListener('click', (event) => { if (event.target === editTransactionModal || event.target.closest('[data-close-edit]')) closeTransactionEditor(); });
if (editTransactionForm) editTransactionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!editingTransactionId || !editTransactionForm.reportValidity()) return;
  if (!databaseSyncAvailable) { editTransactionMessage.textContent = 'Database belum tersambung. Periksa koneksi sebelum menyimpan.'; return; }
  const original = readFinanceTransactions().find((item) => String(item.id) === editingTransactionId);
  if (!original) { editTransactionMessage.textContent = 'Transaksi tidak ditemukan. Muat ulang data dan coba lagi.'; return; }
  const f = editTransactionForm.elements, updated = { ...original, date: f.date.value };
  if (original.type === 'expense') { updated.category = f.category.value; updated.amount = Number(f.amount.value); updated.notes = f.notes.value.trim(); }
  else {
    updated.customer = f.customer.value.trim(); updated.quantity = Number(f.quantity.value); updated.unit = f.unit.value; updated.unitPrice = Number(f.unitPrice.value); updated.amount = Math.round(updated.quantity * updated.unitPrice); updated.status = f.status.value; updated.method = f.method.value;
    if (updated.status === 'Belum Bayar') updated.paidAt = null;
    else if (original.status !== 'Lunas') updated.paidAt = new Date().toISOString();
  }
  const save = editTransactionForm.querySelector('.edit-save-button'); save.disabled = true; editTransactionMessage.textContent = 'Menyimpan perubahan...';
  try {
    await sendDatabaseAction('update', { transaction: updated });
    if (!await syncDatabase()) throw new Error('Perubahan tersimpan, tetapi data terbaru gagal dimuat ulang. Tekan Refresh Data.');
    closeTransactionEditor(); refreshDashboardData(); renderTransactionHistory(); renderMonthlyHistory(); renderReceivables();
  } catch (error) { editTransactionMessage.textContent = `Perubahan gagal disimpan: ${error.message}`; }
  finally { if (save.isConnected) save.disabled = false; }
});
if (editTransactionForm) editTransactionForm.addEventListener('click', (event) => { if (event.target.closest('[data-close-edit]')) closeTransactionEditor(); });

const historyListElement = document.getElementById('riwayat-transaksi');
if (historyListElement) {
  historyListElement.addEventListener('click', async (event) => {
    const editButton = event.target.closest('[data-edit-transaction]');
    if (editButton) { openTransactionEditor(editButton.dataset.editTransaction); return; }
    const button = event.target.closest('[data-delete-transaction]');
    if (!button) return;
    const transactionId = button.dataset.deleteTransaction;
    if (!window.confirm('Hapus transaksi ini? Perubahan akan langsung memengaruhi ringkasan dashboard.')) return;

    try {
      const remaining = readFinanceTransactions().filter((transaction) => String(transaction.id) !== transactionId);
      if (databaseSyncAvailable) {
        try { await sendDatabaseAction('delete', { id: transactionId }); }
        catch (error) { window.alert(`Transaksi gagal dihapus dari database: ${error.message}`); return; }
      }
      localStorage.setItem(financeTransactionsKey, JSON.stringify(remaining));
      renderTransactionHistory();
      renderMonthlyHistory();
      refreshFinanceSummary();
    } catch {
      window.alert('Transaksi tidak dapat dihapus. Periksa penyimpanan browser.');
    }
  });
}

function refreshDashboardData() {
  refreshFinanceSummary();
  renderTransactionHistory();
  renderMonthlyHistory();
  renderReceivables();
}

let dailyHistoryRefreshTimer;
function scheduleDailyHistoryRefresh() {
  window.clearTimeout(dailyHistoryRefreshTimer);
  const now = new Date();
  const nextLocalMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  dailyHistoryRefreshTimer = window.setTimeout(() => {
    refreshDashboardData();
    scheduleDailyHistoryRefresh();
  }, Math.max(1000, nextLocalMidnight.getTime() - now.getTime()));
}

scheduleDailyHistoryRefresh();
window.addEventListener('focus', () => { refreshDashboardData(); syncDatabase(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { refreshDashboardData(); syncDatabase(); }
});

refreshDashboardData();
syncDatabase();
window.addEventListener('storage', (event) => {
  if (event.key === financeTransactionsKey) refreshDashboardData();
});

const expenseForm = document.getElementById('expense-form');
if (expenseForm) {
  const expenseDate = expenseForm.elements['expense-date'];
  const expenseMessage = document.getElementById('expense-message');
  const now = new Date();
  const todayLocal = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  expenseDate.value = todayLocal;

  expenseForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!expenseForm.reportValidity()) return;
    const amount = Number(expenseForm.elements.amount.value);
    const entry = {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      type: 'expense',
      date: expenseDate.value,
      createdAt: new Date().toISOString(),
      category: expenseForm.elements.category.value,
      amount,
      notes: expenseForm.elements.notes.value.trim(),
    };

    try {
      if (databaseSyncAvailable) await sendDatabaseAction('save', { transaction: entry });
      else { expenseMessage.textContent = 'Database belum tersambung. Jalankan aplikasi melalui Laragon sebelum menyimpan.'; return; }
      const transactions = readFinanceTransactions();
      transactions.push(entry);
      localStorage.setItem(financeTransactionsKey, JSON.stringify(transactions));
    } catch (error) {
      expenseMessage.textContent = databaseSyncAvailable ? `Gagal menyimpan ke database: ${error.message}` : 'Data tidak dapat disimpan. Pastikan penyimpanan browser tersedia.';
      return;
    }

    expenseMessage.textContent = `Pengeluaran ${moneyFormatter.format(amount)} (${entry.category}) berhasil disimpan.`;
    expenseForm.reset();
    expenseDate.value = todayLocal;
    refreshDashboardData();
  });
}

const setrikaForm = document.getElementById('setrika-form');
if (setrikaForm) {
  const unitInputs = setrikaForm.querySelectorAll('[name="setrika-unit"]');
  const quantityInput = setrikaForm.elements['setrika-quantity'];
  const unitPriceInput = setrikaForm.elements['unit-price'];
  const totalElement = document.getElementById('setrika-total');
  const messageElement = document.getElementById('setrika-message');
  const customerInput = setrikaForm.elements.customer;
  const customerPicker = document.querySelector('.customer-picker-field');
  const customerSuggestions = document.getElementById('customer-suggestions');
  const customerPickerToggle = document.getElementById('customer-picker-toggle');
  const transactionDateInput = setrikaForm.elements['transaction-date'];
  const customerStorageKey = 'rapiLaundrySetrikaCustomers';
  const dateNow = new Date();
  const localDate = new Date(dateNow.getTime() - dateNow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const formatRupiah = (value) => `Rp ${Math.round(value).toLocaleString('id-ID')}`;
  let customerNames = readCustomerNames();
  let highlightedCustomerIndex = -1;

  function closeCustomerSuggestions() {
    customerSuggestions.hidden = true;
    customerInput.setAttribute('aria-expanded', 'false');
    customerPickerToggle.setAttribute('aria-expanded', 'false');
    highlightedCustomerIndex = -1;
  }

  function selectCustomer(name) {
    customerInput.value = name.trim().replace(/\s+/g, ' ');
    customerInput.setCustomValidity('');
    closeCustomerSuggestions();
    customerInput.focus();
  }

  function renderCustomerSuggestions(showAll = false) {
    customerNames = readCustomerNames();
    const query = customerInput.value.trim().toLocaleLowerCase('id-ID');
    const matches = customerNames.filter((name) => showAll || !query || name.toLocaleLowerCase('id-ID').includes(query));
    customerSuggestions.replaceChildren();

    if (!matches.length) {
      if (showAll && !query) {
        const empty = document.createElement('div');
        empty.className = 'customer-suggestions-empty';
        empty.textContent = 'Belum ada nama pelanggan tersimpan. Ketik nama baru.';
        customerSuggestions.append(empty);
        customerSuggestions.hidden = false;
        customerInput.setAttribute('aria-expanded', 'true');
        customerPickerToggle.setAttribute('aria-expanded', 'true');
      } else {
        closeCustomerSuggestions();
      }
      return;
    }

    matches.forEach((name, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'customer-suggestion-option';
      option.id = `customer-suggestion-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = name;
      option.addEventListener('mousedown', (event) => event.preventDefault());
      option.addEventListener('click', () => selectCustomer(name));
      customerSuggestions.append(option);
    });
    customerSuggestions.hidden = false;
    customerInput.setAttribute('aria-expanded', 'true');
    customerPickerToggle.setAttribute('aria-expanded', 'true');
  }

  customerPickerToggle.addEventListener('click', () => {
    if (customerSuggestions.hidden) {
      renderCustomerSuggestions(true);
      customerInput.focus();
    } else {
      closeCustomerSuggestions();
    }
  });
  customerInput.addEventListener('focus', () => renderCustomerSuggestions());
  customerInput.addEventListener('input', () => {
    customerInput.setCustomValidity('');
    renderCustomerSuggestions();
  });
  customerInput.addEventListener('keydown', (event) => {
    const options = [...customerSuggestions.querySelectorAll('.customer-suggestion-option')];
    if (customerSuggestions.hidden || !options.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      highlightedCustomerIndex = event.key === 'ArrowDown'
        ? (highlightedCustomerIndex + 1) % options.length
        : (highlightedCustomerIndex - 1 + options.length) % options.length;
      options.forEach((option, index) => {
        option.setAttribute('aria-selected', String(index === highlightedCustomerIndex));
        if (index === highlightedCustomerIndex) option.scrollIntoView({ block: 'nearest' });
      });
    } else if (event.key === 'Enter' && highlightedCustomerIndex >= 0) {
      event.preventDefault();
      selectCustomer(options[highlightedCustomerIndex].textContent);
    } else if (event.key === 'Escape') {
      closeCustomerSuggestions();
    }
  });
  document.addEventListener('click', (event) => {
    if (!customerPicker.contains(event.target)) closeCustomerSuggestions();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === customerStorageKey) {
      customerNames = readCustomerNames();
      if (!customerSuggestions.hidden) renderCustomerSuggestions();
    }
  });

  function updateSetrikaTotal() {
    const quantity = Number(quantityInput.value) || 0;
    const unitPrice = Number(unitPriceInput.value) || 0;
    totalElement.textContent = formatRupiah(quantity * unitPrice);
  }

  function setDefaultRate() {
    const isByItem = setrikaForm.elements['setrika-unit'].value === 'item';
    quantityInput.min = isByItem ? '1' : '0.1';
    quantityInput.step = isByItem ? '1' : '0.1';
    quantityInput.placeholder = isByItem ? 'Masukkan jumlah pakaian' : 'Masukkan berat (kg)';
    unitPriceInput.value = isByItem ? '2000' : '8000';
    document.getElementById('setrika-rate-hint').textContent = isByItem
      ? '(tarif contoh per pakaian, dapat diubah)'
      : '(tarif contoh per kg, dapat diubah)';
    updateSetrikaTotal();
  }

  transactionDateInput.value = localDate;
  setDefaultRate();
  unitInputs.forEach((input) => input.addEventListener('change', () => {
    if (input.checked) {
      quantityInput.value = '';
      setDefaultRate();
    }
  }));
  quantityInput.addEventListener('input', updateSetrikaTotal);
  unitPriceInput.addEventListener('input', updateSetrikaTotal);

  setrikaForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!setrikaForm.reportValidity()) return;

    const customerName = customerInput.value.trim();
    if (!customerName) {
      customerInput.setCustomValidity('Nama pelanggan wajib diisi.');
      customerInput.reportValidity();
      return;
    }
    customerInput.setCustomValidity('');
    const total = Number(quantityInput.value) * Number(unitPriceInput.value);
    const status = setrikaForm.elements['setrika-status'].value;
    const method = setrikaForm.elements['setrika-method'].value;
    const unit = setrikaForm.elements['setrika-unit'].value === 'kg' ? 'kg' : 'pakaian';

    const transaction = {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      type: 'income',
      date: transactionDateInput.value,
      createdAt: new Date().toISOString(),
      customer: customerName,
      quantity: Number(quantityInput.value),
      unit,
      unitPrice: Number(unitPriceInput.value),
      amount: total,
      status,
      method,
    };
    try {
      if (databaseSyncAvailable) await sendDatabaseAction('save', { transaction });
      else { messageElement.textContent = 'Database belum tersambung. Jalankan aplikasi melalui Laragon sebelum menyimpan.'; return; }
      const transactions = readFinanceTransactions();
      transactions.push(transaction);
      localStorage.setItem(financeTransactionsKey, JSON.stringify(transactions));
      const normalizedName = customerName.trim();
      customerNames = [normalizedName, ...customerNames.filter((name) => name.toLocaleLowerCase('id-ID') !== normalizedName.toLocaleLowerCase('id-ID'))];
      localStorage.setItem(customerStorageKey, JSON.stringify(customerNames));
      renderCustomerSuggestions();
      renderCustomerDirectory();
    } catch {
      messageElement.textContent = 'Data pemasukan tidak dapat disimpan. Periksa penyimpanan browser.';
      return;
    }

    messageElement.textContent = `Pemasukan ${formatRupiah(total)} untuk ${customerName} (${status}, ${method}) berhasil disimpan.`;
    openReceipt(transaction.id);
    refreshDashboardData();
    setrikaForm.reset();
    transactionDateInput.value = localDate;
    quantityInput.value = '';
    setDefaultRate();
  });

  customerInput.addEventListener('input', () => customerInput.setCustomValidity(''));
}

const dashboardSidebar = document.getElementById('dashboard-sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const sidebarScrim = document.getElementById('sidebar-scrim');

function closeDashboardSidebar() {
  if (dashboardSidebar) dashboardSidebar.classList.remove('open');
  if (sidebarScrim) sidebarScrim.classList.remove('open');
  document.body.classList.remove('drawer-open');
}

function showAppView(viewName) {
  const validViews = ['dashboard', 'income', 'expense', 'history', 'monthly', 'receivables', 'customers'];
  const view = validViews.includes(viewName) ? viewName : 'dashboard';
  document.querySelectorAll('.page-view').forEach((section) => {
    section.hidden = section.dataset.view !== view;
  });
  document.querySelectorAll('[data-view-link]').forEach((link) => {
    const active = link.dataset.viewLink === view;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.body.dataset.currentView = view;
  const mobileTitle = document.querySelector('.mobile-dashboard-bar > strong');
  if (mobileTitle) mobileTitle.textContent = view === 'income' ? 'Input Pemasukan' : view === 'expense' ? 'Input Pengeluaran' : view === 'history' ? 'Riwayat Transaksi' : view === 'monthly' ? 'Riwayat Bulanan' : view === 'receivables' ? 'Piutang' : view === 'customers' ? 'Pelanggan' : 'Dashboard';
  closeDashboardSidebar();
  if (view === 'monthly') {
    const monthSelect = document.getElementById('monthly-month-select');
    if (monthSelect && !monthSelect.dataset.initialized) {
      monthSelect.value = '12';
      selectedMonthlyDay = 2;
      monthSelect.dataset.initialized = 'true';
    }
    renderMonthlyHistory();
  }
  if (view === 'receivables') renderReceivables();
  if (view === 'history') renderTransactionHistory();
  if (view === 'customers') renderCustomerDirectory();
  window.scrollTo(0, 0);
}

function syncAppViewFromHash() {
  const hash = window.location.hash.slice(1);
  const view = hash === 'input-pemasukan-setrika' ? 'income' : hash === 'input-pengeluaran-operasional' ? 'expense' : hash === 'riwayat-transaksi' ? 'history' : hash === 'riwayat-transaksi-bulanan' ? 'monthly' : hash === 'piutang' ? 'receivables' : hash === 'pelanggan' ? 'customers' : 'dashboard';
  showAppView(view);
}

if (sidebarToggle && dashboardSidebar && sidebarScrim) {
  sidebarToggle.addEventListener('click', () => {
    dashboardSidebar.classList.add('open');
    sidebarScrim.classList.add('open');
    document.body.classList.add('drawer-open');
  });
  sidebarScrim.addEventListener('click', closeDashboardSidebar);
}

document.querySelectorAll('[data-view-link]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    const target = link.getAttribute('href');
    if (window.location.hash !== target) window.location.hash = target;
    else showAppView(link.dataset.viewLink);
  });
});
window.addEventListener('hashchange', syncAppViewFromHash);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeDashboardSidebar();
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 760) closeDashboardSidebar();
});
syncAppViewFromHash();


