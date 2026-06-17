/* ============================================================
   ui.js — DOM 渲染与交互逻辑
   ============================================================ */

/** 五星评分 */
function calcStarRating(posRate) {
  const score = Math.round((posRate / 100) * 5 * 10) / 10;
  const full = Math.floor(score);
  const half = (score - full) >= 0.3 ? 1 : 0;
  const empty = 5 - full - half;
  return { score, full, half, empty };
}


/** 渲染星级 HTML（含数字） */
function renderStarsHTML(posRate) {
  const { score, full, half, empty } = calcStarRating(posRate);
  let html = '<span class="stars-visual">';
  for (let i = 0; i < full; i++) html += '<i class="fas fa-star"></i>';
  if (half) html += '<i class="fas fa-star-half-alt"></i>';
  for (let i = 0; i < empty; i++) html += '<i class="far fa-star"></i>';
  html += '</span>';
  html += `<span class="stars-num">${score.toFixed(1)}</span>`;
  return html;
}

const UIRenderer = (() => {

  // ===================== Tab 1: 总览 =====================

  function renderOverview() {
    const compareData = Store.compareData;

    // 更新计数
    const countEl = document.getElementById('overview-count');
    if (countEl) countEl.textContent = `${compareData.length} 款路由器`;

    // 渲染产品卡片
    renderProductCards(compareData);

    // 初始化搜索
    initOverviewSearch();

    // 渲染图表
    Charts.renderOverviewPrice('chart-overview-price', compareData);
    Charts.renderOverviewSentiment('chart-overview-sentiment', compareData);
  }

  function renderProductCards(compareData) {
    const grid = document.getElementById('product-cards-grid');
    if (!grid) return;

    grid.innerHTML = compareData.map(d => {
      const info = Store.getBrandInfo(d.product);
      const total = d.sentiment_distribution.positive +
                    d.sentiment_distribution.neutral +
                    d.sentiment_distribution.negative;
      const posPct = total > 0 ? (d.sentiment_distribution.positive / total * 100).toFixed(0) : 0;
      const neuPct = total > 0 ? (d.sentiment_distribution.neutral / total * 100).toFixed(0) : 0;
      const negPct = total > 0 ? (d.sentiment_distribution.negative / total * 100).toFixed(0) : 0;

      return `
        <div class="product-card card-clickable brand-${info.cls}"
             onclick="navigateToDetail('${escapeHtml(d.product)}')"
             title="点击查看详细分析">
          <div class="product-card-body">
            <span class="brand-badge ${info.cls}">${info.brand}</span>
            <div class="product-card-name" style="margin-top:8px;">${escapeHtml(d.product)}</div>
            <div class="product-card-meta">
              <span class="product-card-price">${d.price || '-'}</span>
              <span class="product-card-reviews">
                <i class="far fa-comment-dots"></i> ${d.review_count} 条评论
              </span>
            </div>
            <div class="mini-sentiment-bar">
              <div class="seg-positive" style="width:${posPct}%;"></div>
              <div class="seg-neutral" style="width:${neuPct}%;"></div>
              <div class="seg-negative" style="width:${negPct}%;"></div>
            </div>
            <div class="mini-sentiment-labels star-row">
              ${renderStarsHTML(posPct)}
              <span class="card-review-count">${d.review_count} 条评论</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  /** 初始化搜索功能 */
  function initOverviewSearch() {
    const input = document.getElementById('overview-search-input');
    const clearBtn = document.getElementById('overview-search-clear');
    if (!input || !clearBtn) return;

    // 移除旧事件（避免重复绑定）
    const newInput = input.cloneNode(true);
    input.parentNode.replaceChild(newInput, input);
    const newClear = clearBtn.cloneNode(true);
    clearBtn.parentNode.replaceChild(newClear, clearBtn);

    const searchInput = document.getElementById('overview-search-input');
    const searchClear = document.getElementById('overview-search-clear');

    // 输入搜索
    searchInput.addEventListener('input', debounce(() => {
      const query = searchInput.value.trim();
      filterProductCards(query);
      searchClear.style.display = query ? 'flex' : 'none';
    }, 250));

    // 清除按钮
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.style.display = 'none';
      filterProductCards('');
      searchInput.focus();
    });

    // Escape 键清除
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        searchInput.value = '';
        searchClear.style.display = 'none';
        filterProductCards('');
        searchInput.blur();
      }
    });
  }

  /** 根据关键词过滤产品卡片 */
  function filterProductCards(query) {
    const grid = document.getElementById('product-cards-grid');
    const countEl = document.getElementById('overview-count');
    if (!grid) return;

    const cards = grid.querySelectorAll('.product-card');
    const compareData = Store.compareData;
    let visibleCount = 0;

    if (!query) {
      // 无搜索 → 显示全部
      cards.forEach(card => {
        card.style.display = '';
        card.style.opacity = '1';
        card.style.transform = '';
      });
      // 移除空状态
      const noResult = grid.querySelector('.search-no-result');
      if (noResult) noResult.remove();
      if (countEl) countEl.textContent = `${compareData.length} 款路由器`;
      // 恢复图表
      Charts.renderOverviewPrice('chart-overview-price', compareData);
      Charts.renderOverviewSentiment('chart-overview-sentiment', compareData);
      return;
    }

    const q = query.toLowerCase();

    cards.forEach(card => {
      const productName = (card.querySelector('.product-card-name')?.textContent || '').toLowerCase();
      const brandBadge = (card.querySelector('.brand-badge')?.textContent || '').toLowerCase();

      // 从 compareData 中查找对应产品的 strengths/weaknesses
      const compareItem = compareData.find(d =>
        d.product.toLowerCase() === productName
      );
      const strengths = (compareItem?.strengths || []).join(' ').toLowerCase();
      const weaknesses = (compareItem?.weaknesses || []).join(' ').toLowerCase();

      // 匹配：产品名 / 品牌 / 优势特性 / 劣势
      const matched = productName.includes(q) ||
                      brandBadge.includes(q) ||
                      strengths.includes(q) ||
                      weaknesses.includes(q);

      if (matched) {
        card.style.display = '';
        card.style.opacity = '1';
        card.style.transform = '';
        visibleCount++;
      } else {
        card.style.display = 'none';
        card.style.opacity = '0';
        card.style.transform = 'scale(0.95)';
      }
    });

    // 更新计数
    if (countEl) {
      countEl.textContent = visibleCount > 0
        ? `${visibleCount} / ${compareData.length} 款路由器`
        : '无匹配产品';
    }

    // 无结果提示
    const existingNoResult = grid.querySelector('.search-no-result');
    if (visibleCount === 0 && !existingNoResult) {
      const noResult = document.createElement('div');
      noResult.className = 'search-no-result';
      noResult.innerHTML = `
        <i class="fas fa-search"></i>
        <p>未找到匹配 " <strong>${escapeHtml(query)}</strong> " 的产品</p>
        <p class="hint">试试搜索品牌名（华硕/华为/小米/中兴）、产品型号或特性关键词（穿墙/稳定/性价比）</p>
      `;
      grid.appendChild(noResult);
    } else if (visibleCount > 0 && existingNoResult) {
      existingNoResult.remove();
    }

    // 更新图表（仅显示匹配产品）
    if (visibleCount > 0) {
      const visibleProducts = [...cards]
        .filter(c => c.style.display !== 'none')
        .map(c => (c.querySelector('.product-card-name')?.textContent || '').trim());
      const filteredData = compareData.filter(d => visibleProducts.includes(d.product));
      Charts.renderOverviewPrice('chart-overview-price', filteredData);
      Charts.renderOverviewSentiment('chart-overview-sentiment', filteredData);
    }
  }

  // ===================== Tab 2: 产品详情 =====================

  async function renderDetail(productName) {
    const name = productName || Store.selectedProduct;
    if (!name) return;

    Store.selectedProduct = name;

    // 渲染产品选择器（仅在首次渲染时）
    const selectorEl = document.getElementById('detail-product-selector');
    if (selectorEl && !selectorEl.dataset.rendered) {
      renderProductSelector(selectorEl, name);
      selectorEl.dataset.rendered = '1';
    } else {
      // 更新选中状态
      updateProductSelectorActive(name);
    }

    // 获取详情数据
    let data = Store.getProductDetail(name);
    if (!data) {
      try {
        data = await RouterAPI.getProductDetail(name);
        Store.cacheProductDetail(name, data);
      } catch (err) {
        showToast('加载产品详情失败: ' + err.message, 'error');
        return;
      }
    }

    // 渲染各部分
    renderDetailStats(data);
    renderDetailAdvantages(data.relative_advantages || {});
    renderDetailStrengthsWeaknesses(data.summary || {});
    renderDetailIssueExamples(data.issue_analysis || {});
    updateWordcloud(name);

    // 渲染图表
    Charts.renderDetailDonut('chart-detail-donut', data.sentiment_distribution || {});
    Charts.renderDetailRadar('chart-detail-radar', data.positive_features || {});
    Charts.renderDetailKeywords('chart-detail-pos-keywords',
      data.top_positive_keywords || [], '#10b981', true);
    Charts.renderDetailKeywords('chart-detail-neg-keywords',
      data.top_negative_keywords || [], '#ef4444', false);
    Charts.renderDetailIssues('chart-detail-issues', data.issue_analysis || {});
  }

  function renderProductSelector(container, activeName) {
    const names = Store.getProductNames();
    container.innerHTML = names.map(name => {
      const info = Store.getBrandInfo(name);
      const activeClass = (name === activeName) ? `active ${info.cls}` : '';
      return `
        <button class="product-chip ${activeClass}"
                data-product="${escapeHtml(name)}"
                onclick="UIRenderer.selectDetailProduct('${escapeHtml(name)}')">
          ${escapeHtml(name)}
        </button>
      `;
    }).join('');
  }

  function updateProductSelectorActive(activeName) {
    const chips = document.querySelectorAll('#detail-product-selector .product-chip');
    chips.forEach(chip => {
      const pName = chip.dataset.product;
      const info = Store.getBrandInfo(pName);
      if (pName === activeName) {
        chip.className = `product-chip active ${info.cls}`;
      } else {
        chip.className = 'product-chip';
      }
    });
  }

  function selectDetailProduct(name) {
    Store.selectedProduct = name;
    window.location.hash = 'detail/' + encodeURIComponent(name);
    renderDetail(name);
  }

  function renderDetailStats(data) {
    const container = document.getElementById('detail-stats');
    if (!container) return;

    const dist = data.sentiment_distribution || {};
    const total = dist.positive + dist.neutral + dist.negative;
    const posRate = total > 0 ? (dist.positive / total * 100) : 0;

    container.innerHTML = `
      <div class="stat-card stat-card-star">
        <div class="stat-icon star"><i class="fas fa-star"></i></div>
        <div class="stat-info">
          <div class="stat-value stat-value-stars">${renderStarsHTML(posRate)}</div>
          <div class="stat-label">综合评分</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon positive"><i class="fas fa-smile"></i></div>
        <div class="stat-info">
          <div class="stat-value">${dist.positive || 0}</div>
          <div class="stat-label">好评</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon negative"><i class="fas fa-frown"></i></div>
        <div class="stat-info">
          <div class="stat-value">${dist.negative || 0}</div>
          <div class="stat-label">差评</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon total"><i class="fas fa-database"></i></div>
        <div class="stat-info">
          <div class="stat-value">${total}</div>
          <div class="stat-label">总评论数</div>
        </div>
      </div>
    `;
  }

  function renderDetailAdvantages(relativeAdvantages) {
    const container = document.getElementById('detail-advantages');
    if (!container) return;

    const entries = Object.entries(relativeAdvantages);
    if (entries.length === 0) {
      container.innerHTML = '<div style="color:var(--text-muted);text-align:center;padding:16px;">暂无优势数据</div>';
      return;
    }

    container.innerHTML = entries.map(([feature, info]) => {
      const pct = info.percentage || 0;
      const level = info.level || '一般';
      return `
        <div class="advantage-item">
          <span class="advantage-label">${feature}</span>
          <div class="advantage-bar-wrap">
            <div class="advantage-bar-fill level-${level}"
                 style="width:${Math.max(pct * 2.5, 8)}%;">
              ${pct.toFixed(1)}%
            </div>
          </div>
          <span class="advantage-level-badge level-${level}">${level}</span>
        </div>
      `;
    }).join('');
  }

  function renderDetailStrengthsWeaknesses(summary) {
    const strengthsEl = document.getElementById('detail-strengths');
    const weaknessesEl = document.getElementById('detail-weaknesses');

    if (strengthsEl) {
      const strengths = summary.strengths || [];
      strengthsEl.innerHTML = strengths.length > 0
        ? strengths.map(s => `<span class="tag-item strength"><i class="fas fa-check"></i> ${escapeHtml(s)}</span>`).join('')
        : '<span style="color:var(--text-muted);font-size:0.85rem;">暂无数据</span>';
    }

    if (weaknessesEl) {
      const weaknesses = summary.weaknesses || [];
      weaknessesEl.innerHTML = weaknesses.length > 0
        ? weaknesses.map(w => `<span class="tag-item weakness"><i class="fas fa-times"></i> ${escapeHtml(w)}</span>`).join('')
        : '<span style="color:var(--text-muted);font-size:0.85rem;">暂无数据</span>';
    }
  }

  function renderDetailIssueExamples(issueAnalysis) {
    const container = document.getElementById('detail-issue-examples');
    if (!container) return;

    const entries = Object.entries(issueAnalysis)
      .sort((a, b) => b[1].count - a[1].count);

    if (entries.length === 0) {
      container.innerHTML = '<div style="color:var(--text-muted);text-align:center;padding:16px;">暂无问题数据</div>';
      return;
    }

    container.innerHTML = entries.map(([category, info], idx) => {
      const examples = (info.examples || []).slice(0, 3);
      return `
        <div class="issue-item ${idx === 0 ? 'open' : ''}">
          <div class="issue-header" onclick="UIRenderer.toggleIssue(this.parentElement)">
            <span class="issue-name">${escapeHtml(category)}</span>
            <span class="issue-count">${info.count} 条</span>
            <i class="fas fa-chevron-down issue-arrow"></i>
          </div>
          <div class="issue-examples">
            ${examples.map(e => `<p class="example-text">"${escapeHtml(e)}"</p>`).join('')}
            ${examples.length === 0 ? '<p class="example-text" style="color:var(--text-muted);">暂无示例</p>' : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function toggleIssue(element) {
    element.classList.toggle('open');
  }

  function updateWordcloud(productName) {
    const img = document.getElementById('wordcloud-image');
    if (!img) return;

    const sentiment = document.querySelector('.wordcloud-toggle button.active')?.dataset?.wc || 'positive';
    const url = RouterAPI.getWordcloudUrl(productName, sentiment);

    img.style.opacity = '0.5';
    img.src = url;
    img.onload = () => { img.style.opacity = '1'; };
    img.onerror = () => {
      img.style.opacity = '1';
      img.alt = '词云暂不可用';
      // 显示占位符
      const wrap = document.getElementById('detail-wordcloud');
      if (wrap && !wrap.querySelector('.wordcloud-placeholder')) {
        const ph = document.createElement('div');
        ph.className = 'wordcloud-placeholder';
        ph.style.cssText = 'color:var(--text-muted);padding:40px;text-align:center;';
        ph.innerHTML = '<i class="fas fa-cloud" style="font-size:2rem;opacity:0.3;"></i><p style="margin-top:8px;">词云暂不可用</p>';
        wrap.appendChild(ph);
      }
    };
  }

  // 词云切换事件（在 renderDetail 中绑定一次）
  function initWordcloudToggle() {
    const buttons = document.querySelectorAll('.wordcloud-toggle button');
    buttons.forEach(btn => {
      // 移除旧事件（避免重复绑定）
      btn.replaceWith(btn.cloneNode(true));
    });
    // 重新获取并绑定
    document.querySelectorAll('.wordcloud-toggle button').forEach(btn => {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.wordcloud-toggle button').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        if (Store.selectedProduct) {
          updateWordcloud(Store.selectedProduct);
        }
      });
    });
  }

  // ===================== Tab 3: 对比分析 =====================

  function renderCompare() {
    // 渲染多选选择器
    renderMultiSelector();

    // 绑定全选/取消事件
    document.getElementById('btn-select-all')?.addEventListener('click', () => {
      const names = Store.getProductNames();
      Store.compareSelected = new Set(names);
      updateCompareView();
    });

    document.getElementById('btn-deselect-all')?.addEventListener('click', () => {
      Store.compareSelected = new Set();
      updateCompareView();
    });

    // 检查是否有选中产品（例如从详情页跳转过来）
    if (Store.compareSelected.size >= 2) {
      updateCompareView();
    }
  }

  function renderMultiSelector() {
    const container = document.getElementById('compare-selector');
    if (!container) return;

    const names = Store.getProductNames();

    container.innerHTML = names.map(name => {
      const info = Store.getBrandInfo(name);
      const checked = Store.compareSelected.has(name);
      return `
        <div class="multi-chip ${checked ? 'checked ' + info.cls : ''}"
             data-product="${escapeHtml(name)}"
             onclick="UIRenderer.toggleCompareProduct('${escapeHtml(name)}')">
          <i class="fas fa-check check-icon"></i>
          ${escapeHtml(name)}
        </div>
      `;
    }).join('');
  }

  function toggleCompareProduct(name) {
    if (Store.compareSelected.has(name)) {
      Store.compareSelected.delete(name);
    } else {
      Store.compareSelected.add(name);
    }
    updateCompareView();
  }

  function updateCompareView() {
    // 更新芯片选中状态
    document.querySelectorAll('#compare-selector .multi-chip').forEach(chip => {
      const pName = chip.dataset.product;
      const info = Store.getBrandInfo(pName);
      if (Store.compareSelected.has(pName)) {
        chip.className = `multi-chip checked ${info.cls}`;
      } else {
        chip.className = 'multi-chip';
      }
    });

    // 更新计数
    const countEl = document.getElementById('compare-select-count');
    if (countEl) countEl.textContent = `已选 ${Store.compareSelected.size} 个`;

    // 显示/隐藏内容
    const emptyState = document.getElementById('compare-empty');
    const contentArea = document.getElementById('compare-content');

    if (Store.compareSelected.size < 2) {
      if (emptyState) emptyState.style.display = 'block';
      if (contentArea) contentArea.style.display = 'none';
      return;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (contentArea) contentArea.style.display = 'block';

    // 获取选中产品数据
    const selectedNames = [...Store.compareSelected];
    const selectedData = Store.compareData.filter(d => selectedNames.includes(d.product));

    if (selectedData.length < 2) return;

    // 渲染图表
    Charts.renderComparePrice('chart-compare-price', selectedData);
    Charts.renderCompareReviews('chart-compare-reviews', selectedData);
    Charts.renderCompareSentiment('chart-compare-sentiment', selectedData);
    Charts.renderCompareRadar('chart-compare-radar', selectedData);
    Charts.renderCompareIssues('chart-compare-issues', selectedData);

    // 渲染对比表格
    renderCompareTable(selectedData);
  }

  function renderCompareTable(selectedData) {
    const container = document.getElementById('compare-table-wrap');
    if (!container) return;

    container.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>产品</th>
            <th>品牌</th>
            <th>价格</th>
            <th>评论数</th>
            <th>综合评分</th>
            <th>突出优势</th>
            <th>主要不足</th>
          </tr>
        </thead>
        <tbody>
          ${selectedData.map(d => {
            const info = Store.getBrandInfo(d.product);
            const total = d.sentiment_distribution.positive +
                          d.sentiment_distribution.neutral +
                          d.sentiment_distribution.negative;
            const posRate = total > 0 ? (d.sentiment_distribution.positive / total * 100).toFixed(1) : 0;

            const strengths = (d.strengths || []).slice(0, 3);
            const weaknesses = (d.weaknesses || []).slice(0, 3);

            return `
              <tr>
                <td><strong>${escapeHtml(d.product)}</strong></td>
                <td><span class="brand-badge ${info.cls}">${info.brand}</span></td>
                <td><strong style="color:#ef4444;">¥${d.price || '-'}</strong></td>
                <td>${d.review_count} 条</td>
                <td>${renderStarsHTML(posRate)}</td>
                <td>
                  <div class="tag-list">
                    ${strengths.map(s => `<span class="tag good">${escapeHtml(s)}</span>`).join('')}
                    ${strengths.length === 0 ? '<span style="color:var(--text-muted);font-size:0.8rem;">-</span>' : ''}
                  </div>
                </td>
                <td>
                  <div class="tag-list">
                    ${weaknesses.map(w => `<span class="tag bad">${escapeHtml(w)}</span>`).join('')}
                    ${weaknesses.length === 0 ? '<span style="color:var(--text-muted);font-size:0.8rem;">-</span>' : ''}
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  // ===================== 工具函数 =====================

  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // ===================== 初始化事件委托 =====================

  function initGlobalEvents() {
    // 词云切换
    initWordcloudToggle();
    // 每隔一段时间检查一次（因为 DOM 可能在渲染后更新）
    document.addEventListener('click', (e) => {
      if (e.target.closest('.wordcloud-toggle button')) {
        // 已在 initWordcloudToggle 中处理，这里做 fallback
        const btn = e.target.closest('.wordcloud-toggle button');
        if (btn && Store.selectedProduct) {
          updateWordcloud(Store.selectedProduct);
        }
      }
    });
  }

  // 页面加载完毕后初始化
  document.addEventListener('DOMContentLoaded', () => {
    initGlobalEvents();
  });

  // ---- 公开接口 ----
  return {
    renderOverview,
    renderDetail,
    renderCompare,
    selectDetailProduct,
    toggleCompareProduct,
    toggleIssue,
    escapeHtml
  };
})();
