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

