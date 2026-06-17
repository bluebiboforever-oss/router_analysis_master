/* ============================================================
   store.js — 全局状态管理 & 缓存
   ============================================================ */

const Store = {
  /** 产品列表 [{name, price}] */
  products: [],

  /** 对比数据（总览和对比 Tab 复用） */
  compareData: [],

  /** 产品详情缓存 { 产品名: data } */
  productDetailCache: {},

  /** 当前激活的 Tab */
  currentTab: 'overview',

  /** 当前选中的产品名称（详情 Tab） */
  selectedProduct: null,

  /** 对比 Tab 中选中的产品名称集合 */
  compareSelected: new Set(),

  // ---- 方法 ----

  setProducts(list) {
    this.products = list;
  },

  setCompareData(list) {
    this.compareData = list;
  },

  cacheProductDetail(name, data) {
    this.productDetailCache[name] = data;
  },

  getProductDetail(name) {
    return this.productDetailCache[name] || null;
  },

  /**
   * 根据产品名获取品牌信息
   */
  getBrandInfo(productName) {
    if (productName.includes('华硕')) return { brand: '华硕', cls: 'asus', color: '#2563eb' };
    if (productName.includes('华为')) return { brand: '华为', cls: 'huawei', color: '#dc2626' };
    if (productName.includes('小米')) return { brand: '小米', cls: 'xiaomi', color: '#ea580c' };
    if (productName.includes('中兴')) return { brand: '中兴', cls: 'zte', color: '#0f766e' };
    return { brand: '未知', cls: 'unknown', color: '#6b7280' };
  },

  /**
   * 获取所有产品名称列表
   */
  getProductNames() {
    if (this.compareData.length > 0) {
      return this.compareData.map(c => c.product);
    }
    return this.products.map(p => p.name);
  }
};
