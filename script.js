const moneyFormatter = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

function setFinanceSummary(period, income, expense, receivable) {
  document.getElementById(`${period}-income`).textContent = moneyFormatter.format(income);
  document.getElementById(`${period}-expense`).textContent = moneyFormatter.format(expense);
  document.getElementById(`${period}-profit`).textContent = moneyFormatter.format(income - expense);
  document.getElementById(`${period}-receivable`).textContent = moneyFormatter.format(receivable);
}

const financeDate = new Date();
const todayLabel = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(financeDate);
const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(financeDate);
const todayDateElement = document.getElementById('today-period-date');
const monthDateElement = document.getElementById('month-period-date');
if (todayDateElement && monthDateElement) {
  todayDateElement.textContent = todayLabel;
  monthDateElement.textContent = monthLabel;
  // Nilai pemasukan, pengeluaran, dan piutang ini adalah data contoh hingga tersedia backend transaksi.
  setFinanceSummary('today', 1425000, 350000, 275000);
  setFinanceSummary('month', 18750000, 5200000, 1350000);
}

const setrikaForm = document.getElementById('setrika-form');
if (setrikaForm) {
  const unitInputs = setrikaForm.querySelectorAll('[name="setrika-unit"]');
  const quantityInput = setrikaForm.elements['setrika-quantity'];
  const unitPriceInput = setrikaForm.elements['unit-price'];
  const totalElement = document.getElementById('setrika-total');
  const messageElement = document.getElementById('setrika-message');
  const customerInput = setrikaForm.elements.customer;
  const customerHistory = document.getElementById('customer-history');
  const transactionDateInput = setrikaForm.elements['transaction-date'];
  const customerStorageKey = 'rapiLaundrySetrikaCustomers';
  const dateNow = new Date();
  const localDate = new Date(dateNow.getTime() - dateNow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const formatRupiah = (value) => `Rp ${Math.round(value).toLocaleString('id-ID')}`;
  let customerNames = [];

  try {
    const savedNames = JSON.parse(localStorage.getItem(customerStorageKey) || '[]');
    if (Array.isArray(savedNames)) customerNames = savedNames.filter((name) => typeof name === 'string');
  } catch {
    customerNames = [];
  }

  function renderCustomerHistory() {
    customerHistory.replaceChildren(...customerNames.map((name) => {
      const option = document.createElement('option');
      option.value = name;
      return option;
    }));
  }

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
  renderCustomerHistory();
  setDefaultRate();
  unitInputs.forEach((input) => input.addEventListener('change', () => {
    if (input.checked) {
      quantityInput.value = '';
      setDefaultRate();
    }
  }));
  quantityInput.addEventListener('input', updateSetrikaTotal);
  unitPriceInput.addEventListener('input', updateSetrikaTotal);

  setrikaForm.addEventListener('submit', (event) => {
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

    customerNames = [customerName, ...customerNames.filter((name) => name.toLocaleLowerCase('id-ID') !== customerName.toLocaleLowerCase('id-ID'))].slice(0, 20);
    try {
      localStorage.setItem(customerStorageKey, JSON.stringify(customerNames));
      renderCustomerHistory();
    } catch {
      // Form tetap bisa digunakan jika penyimpanan browser dinonaktifkan.
    }

    messageElement.textContent = `Input ${formatRupiah(total)} untuk ${customerName} (${quantityInput.value} ${unit}, ${status}, ${method}) berhasil diproses di halaman ini. Data transaksi belum tersimpan ke server.`;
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
  dashboardSidebar.classList.remove('open');
  sidebarScrim.classList.remove('open');
  document.body.classList.remove('drawer-open');
}

sidebarToggle.addEventListener('click', () => {
  dashboardSidebar.classList.add('open');
  sidebarScrim.classList.add('open');
  document.body.classList.add('drawer-open');
});
sidebarScrim.addEventListener('click', closeDashboardSidebar);
document.querySelectorAll('.dashboard-nav-item').forEach((item) => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.dashboard-nav-item').forEach((link) => {
      link.classList.remove('active');
      link.removeAttribute('aria-current');
    });
    item.classList.add('active');
    item.setAttribute('aria-current', 'page');
    closeDashboardSidebar();
  });
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeDashboardSidebar();
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 760) closeDashboardSidebar();
});

const sidebar = document.getElementById('sidebar');
const rightPanel = document.getElementById('right-panel');
const scrim = document.getElementById('scrim');
const menuToggle = document.getElementById('menu-toggle');
const activityToggle = document.getElementById('activity-toggle');

function closeDrawers() {
  sidebar.classList.remove('open');
  rightPanel.classList.remove('open');
  scrim.classList.remove('show');
  document.body.classList.remove('drawer-open');
}

function openDrawer(drawer) {
  closeDrawers();
  drawer.classList.add('open');
  scrim.classList.add('show');
  document.body.classList.add('drawer-open');
}

menuToggle.addEventListener('click', () => openDrawer(sidebar));
activityToggle.addEventListener('click', () => openDrawer(rightPanel));
scrim.addEventListener('click', closeDrawers);
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeDrawers));
document.querySelectorAll('.nav-item').forEach((link) => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((item) => item.classList.remove('active'));
    link.classList.add('active');
    closeDrawers();
  });
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeDrawers();
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 760) closeDrawers();
});

