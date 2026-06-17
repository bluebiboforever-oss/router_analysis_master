/* ============================================================
   api.js — API 请求封装
   ============================================================ */

const RouterAPI = {
  /**
   * 通用 fetch 封装
   */
  async _fetch(url) {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`API 请求失败: ${res.status} ${res.statusText}`);
    }
    return res.json();
  },

  /** 获取所有产品列表（含价格） */
  async getProducts() {
    return this._fetch('/api/products');
  },

  /** 获取所有产品摘要（含优缺点） */
  async getSummary() {
    return this._fetch('/api/summary');
  },

  /** 获取单个产品详细分析 */
  async getProductDetail(name) {
    return this._fetch('/api/product/' + encodeURIComponent(name));
  },

  /** 获取单个产品情感分布 */
  async getSentiment(name) {
    return this._fetch('/api/sentiment/' + encodeURIComponent(name));
  },

  /** 获取词云图片 URL */
  getWordcloudUrl(name, sentiment) {
    return '/api/wordcloud/' + encodeURIComponent(name) + '/' + sentiment;
  },

  /** 获取所有产品对比数据 */
  async getCompare() {
    return this._fetch('/api/compare');
  }
};
