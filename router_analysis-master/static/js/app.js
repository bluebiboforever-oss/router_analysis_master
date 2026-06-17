/* ============================================================
   app.js — 应用入口、Tab 路由、初始化
   ============================================================ */

document.addEventListener('DOMContentLoaded', async () => {
  // ---- 初始化 ----
  initNavigation();
  initHashRouting();

  try {
    showGlobalLoading(true);

    // 并行加载初始数据
    const [productsRes, compareRes] = await Promise.all([
      RouterAPI.getProducts(),
      RouterAPI.getCompare()
    ]);

    Store.setProducts(productsRes.products);
    Store.setCompareData(compareRes.compare);

    // 默认选中第一个产品
    const names = Store.getProductNames();
    if (names.length > 0) {
      Store.selectedProduct = names[0];
    }

    // 根据 URL hash 决定初始 Tab
    const hash = window.location.hash.slice(1) || 'overview';
    const [tab, param] = hash.includes('/') ? hash.split('/') : [hash, null];

    if (param && tab === 'detail') {
      Store.selectedProduct = decodeURIComponent(param);
    }

    switchTab(tab);
    showGlobalLoading(false);
  } catch (err) {
    console.error('数据加载失败:', err);
    showToast('数据加载失败，请刷新页面重试', 'error');
    showGlobalLoading(false);
  }

  // 窗口缩放 → 图表自适应
  window.addEventListener('resize', debounce(() => {
    Charts.resizeAll();
  }, 200));
});

// ---- 全局加载状态 ----
function showGlobalLoading(show) {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) {
    overlay.style.display = show ? 'flex' : 'none';
  }
}

// ---- 导航初始化 ----
function initNavigation() {
  const navTabs = document.querySelectorAll('.nav-tab');
  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      switchTab(target);
    });
  });
}

// ---- Hash 路由 ----
function initHashRouting() {
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.slice(1) || 'overview';
    const [tab, param] = hash.includes('/') ? hash.split('/') : [hash, null];

    if (param && tab === 'detail') {
      Store.selectedProduct = decodeURIComponent(param);
    }

    switchTab(tab, true);
  });
}

// ---- Tab 切换 ----
let _tabRendered = { overview: false, detail: false, compare: false };
let _lastDetailProduct = null;

function switchTab(tabName, fromHash = false) {
  // 更新导航高亮
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tabName);
  });

  // 切换内容区
  document.querySelectorAll('.tab-content').forEach(el => {
    el.classList.toggle('active', el.id === 'tab-' + tabName);
  });

  Store.currentTab = tabName;

  // 更新 URL hash
  if (!fromHash) {
    let hash = tabName;
    if (tabName === 'detail' && Store.selectedProduct) {
      hash = 'detail/' + encodeURIComponent(Store.selectedProduct);
    }
    window.location.hash = hash;
  }

  // 检测详情 Tab 产品是否变化，需要重新渲染
  const detailProductChanged = (tabName === 'detail' &&
    _lastDetailProduct !== Store.selectedProduct);

  // 延迟渲染（确保 display:block 已生效）
  setTimeout(() => {
    switch (tabName) {
      case 'overview':
        if (!_tabRendered.overview) {
          UIRenderer.renderOverview();
          _tabRendered.overview = true;
        } else {
          Charts.resizeAll();
        }
        break;
      case 'detail':
        if (!_tabRendered.detail || detailProductChanged) {
          UIRenderer.renderDetail();
          _tabRendered.detail = true;
          _lastDetailProduct = Store.selectedProduct;
        } else {
          Charts.resizeAll();
        }
        break;
      case 'compare':
        if (!_tabRendered.compare) {
          UIRenderer.renderCompare();
          _tabRendered.compare = true;
        } else {
          Charts.resizeAll();
        }
        break;
    }
  }, 50);
}

// ---- 工具函数 ----

/** 防抖 */
function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

/** Toast 提示 */
function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const icons = { error: 'fa-exclamation-circle', success: 'fa-check-circle', info: 'fa-info-circle' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i> ${message}`;
  container.appendChild(toast);

  setTimeout(() => toast.classList.add('toast-exit'), duration - 300);
  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, duration);
}

/** 跳转到产品详情 */
function navigateToDetail(productName) {
  Store.selectedProduct = productName;
  switchTab('detail');
}
