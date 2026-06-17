/* ============================================================
   charts.js — ECharts 图表工厂
   ============================================================ */

const Charts = (() => {
  /** 存储所有 ECharts 实例 */
  const instances = [];

  /** 跟踪实例 */
  function track(instance) {
    if (instance) instances.push(instance);
    return instance;
  }

  /** 销毁所有实例 */
  function disposeAll() {
    instances.forEach(inst => {
      try { inst.dispose(); } catch (e) { /* 忽略 */ }
    });
    instances.length = 0;
  }

  /** 自适应所有实例 */
  function resizeAll() {
    instances.forEach(inst => {
      try { inst.resize(); } catch (e) { /* 忽略 */ }
    });
  }

  /** 获取或创建 ECharts 实例 */
  function getOrCreate(domId) {
    const dom = document.getElementById(domId);
    if (!dom) return null;
    let instance = echarts.getInstanceByDom(dom);
    if (!instance) {
      instance = echarts.init(dom);
      track(instance);
    }
    return instance;
  }

  /** 通用文本样式 */
  const TEXT_STYLE = {
    fontFamily: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif'
  };

  // ========== 总览 Tab 图表 ==========

  /** 价格横向柱状图 */
  function renderOverviewPrice(domId, compareData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const sorted = [...compareData].sort((a, b) => (b.price || 0) - (a.price || 0));
    const names = sorted.map(d => d.product);
    const prices = sorted.map(d => d.price || 0);
    const colors = sorted.map(d => Store.getBrandInfo(d.product).color);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: p => `${p[0].name}<br/>价格: <b>¥${p[0].value}</b>`
      },
      grid: { left: 130, right: 40, top: 10, bottom: 20 },
      xAxis: {
        type: 'value',
        name: '价格 (¥)',
        nameTextStyle: { fontSize: 11, color: '#6b7280' },
        axisLabel: { formatter: '¥{value}' }
      },
      yAxis: {
        type: 'category',
        data: names.reverse(),
        axisLabel: { fontSize: 11, width: 120, overflow: 'truncate' },
        inverse: true
      },
      series: [{
        type: 'bar',
        data: prices.reverse().map((v, i) => ({
          value: v,
          itemStyle: {
            color: colors.reverse()[i],
            borderRadius: [0, 4, 4, 0]
          }
        })),
        barWidth: 18,
        label: {
          show: true,
          position: 'right',
          formatter: '¥{c}',
          fontSize: 10,
          color: '#6b7280'
        },
        emphasis: {
          itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.2)' }
        }
      }]
    }, true);

    // 点击跳转详情
    instance.off('click');
    instance.on('click', (params) => {
      const name = params.name;
      if (name) navigateToDetail(name);
    });

    return instance;
  }

  /** 情感分布堆叠柱状图 */
  function renderOverviewSentiment(domId, compareData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const names = compareData.map(d => d.product);
    const posData = compareData.map(d => d.sentiment_distribution.positive || 0);
    const neuData = compareData.map(d => d.sentiment_distribution.neutral || 0);
    const negData = compareData.map(d => d.sentiment_distribution.negative || 0);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: params => {
          let s = `<b>${params[0].name}</b><br/>`;
          params.forEach(p => {
            s += `${p.marker} ${p.seriesName}: ${p.value} 条<br/>`;
          });
          return s;
        }
      },
      legend: {
        data: ['好评', '中评', '差评'],
        bottom: 0,
        textStyle: { fontSize: 11 }
      },
      grid: { left: 130, right: 40, top: 10, bottom: 40 },
      xAxis: {
        type: 'value',
        axisLabel: { formatter: '{value} 条' }
      },
      yAxis: {
        type: 'category',
        data: names,
        axisLabel: { fontSize: 11, width: 120, overflow: 'truncate' }
      },
      series: [
        {
          name: '好评',
          type: 'bar',
          stack: 'total',
          data: posData,
          itemStyle: { color: '#10b981' },
          barWidth: 20
        },
        {
          name: '中评',
          type: 'bar',
          stack: 'total',
          data: neuData,
          itemStyle: { color: '#f59e0b' }
        },
        {
          name: '差评',
          type: 'bar',
          stack: 'total',
          data: negData,
          itemStyle: { color: '#ef4444', borderRadius: [0, 4, 4, 0] }
        }
      ]
    }, true);

    return instance;
  }

  // ========== 详情 Tab 图表 ==========

  /** 情感环形图 */
  function renderDetailDonut(domId, distribution) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const total = distribution.positive + distribution.neutral + distribution.negative;

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} 条'
      },
      legend: {
        bottom: 0,
        textStyle: { fontSize: 11 }
      },
      series: [{
        type: 'pie',
        radius: ['48%', '74%'],
        center: ['50%', '46%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 6,
          borderColor: '#fff',
          borderWidth: 3
        },
        label: { show: false },
        emphasis: {
          label: { show: true, fontSize: 16, fontWeight: 'bold' },
          scaleSize: 8
        },
        data: [
          { value: distribution.positive, name: '好评', itemStyle: { color: '#10b981' } },
          { value: distribution.neutral, name: '中评', itemStyle: { color: '#f59e0b' } },
          { value: distribution.negative, name: '差评', itemStyle: { color: '#ef4444' } }
        ]
      }],
      graphic: [{
        type: 'text',
        left: 'center',
        top: '40%',
        style: {
          text: total,
          textAlign: 'center',
          fontSize: 22,
          fontWeight: 'bold',
          fill: '#1f2937'
        }
      }, {
        type: 'text',
        left: 'center',
        top: '52%',
        style: {
          text: '总评论数',
          textAlign: 'center',
          fontSize: 12,
          fill: '#9ca3af'
        }
      }]
    }, true);

    return instance;
  }

  /** 优点维度雷达图 */
  function renderDetailRadar(domId, positiveFeatures) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const dims = ['穿墙能力强', '运行稳定', '网速快', '安装简单', '性价比高'];
    const values = dims.map(d => positiveFeatures[d] || 0);
    const maxVal = Math.max(...values, 1);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'item',
        formatter: p => `${p.name}: <b>${p.value} 条提及</b>`
      },
      radar: {
        center: ['50%', '52%'],
        radius: '68%',
        indicator: dims.map(d => ({
          name: d,
          max: Math.ceil(maxVal * 1.3)
        })),
        axisName: { fontSize: 11, color: '#374151' },
        shape: 'polygon',
        splitArea: {
          areaStyle: { color: ['rgba(59,130,246,0.02)', 'rgba(59,130,246,0.04)'] }
        }
      },
      series: [{
        type: 'radar',
        data: [{
          value: values,
          name: '优点命中数',
          areaStyle: { color: 'rgba(59,130,246,0.2)' },
          lineStyle: { color: '#3b82f6', width: 2 },
          itemStyle: { color: '#3b82f6' },
          symbol: 'circle',
          symbolSize: 6
        }]
      }]
    }, true);

    return instance;
  }

  /** 关键词横向柱状图 */
  function renderDetailKeywords(domId, keywords, color, isPositive = true) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    // 取 Top 15，反转让大的在上面
    const data = [...keywords].slice(0, 15).reverse();

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: p => `"${p[0].name}" 出现 <b>${p[0].value} 次</b>`
      },
      grid: { left: 100, right: 30, top: 6, bottom: 14 },
      xAxis: {
        type: 'value',
        axisLabel: { fontSize: 10 },
        splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } }
      },
      yAxis: {
        type: 'category',
        data: data.map(k => k.word),
        axisLabel: { fontSize: 11 },
        axisTick: { show: false }
      },
      series: [{
        type: 'bar',
        data: data.map((k, i) => ({
          value: k.count,
          itemStyle: {
            color: color,
            borderRadius: [0, 4, 4, 0],
            opacity: 1 - i * 0.03
          }
        })),
        barWidth: 14,
        label: {
          show: true,
          position: 'right',
          fontSize: 10,
          color: '#6b7280'
        }
      }]
    }, true);

    return instance;
  }

  /** 问题分析柱状图 */
  function renderDetailIssues(domId, issueAnalysis) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const issues = Object.entries(issueAnalysis)
      .sort((a, b) => b[1].count - a[1].count);
    const names = issues.map(i => i[0]);
    const counts = issues.map(i => i[1].count);
    const colors = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#06b6d4', '#3b82f6', '#8b5cf6'];

    // 反转数据让最大的在上面
    names.reverse();
    counts.reverse();

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: p => `<b>${p[0].name}</b><br/>提及: <b>${p[0].value} 次</b>`
      },
      grid: { left: 100, right: 40, top: 10, bottom: 14 },
      xAxis: {
        type: 'value',
        axisLabel: { fontSize: 10 },
        splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } }
      },
      yAxis: {
        type: 'category',
        data: names,
        axisLabel: { fontSize: 11 },
        axisTick: { show: false }
      },
      series: [{
        type: 'bar',
        data: counts.map((v, i) => ({
          value: v,
          itemStyle: {
            color: colors[i % colors.length],
            borderRadius: [0, 4, 4, 0]
          }
        })),
        barWidth: 16,
        label: {
          show: true,
          position: 'right',
          fontSize: 10,
          fontWeight: 600,
          color: '#6b7280'
        }
      }]
    }, true);

    return instance;
  }

  // ========== 对比 Tab 图表 ==========

  /** 价格分组柱状图 */
  function renderComparePrice(domId, selectedData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const names = selectedData.map(d => d.product);
    const prices = selectedData.map(d => d.price || 0);
    const colors = selectedData.map(d => Store.getBrandInfo(d.product).color);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: p => `${p[0].name}<br/>价格: <b>¥${p[0].value}</b>`
      },
      grid: { left: 30, right: 20, top: 10, bottom: 50 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { rotate: 25, fontSize: 10, interval: 0 }
      },
      yAxis: {
        type: 'value',
        name: '价格 (¥)',
        axisLabel: { formatter: '¥{value}' }
      },
      series: [{
        type: 'bar',
        data: prices.map((v, i) => ({
          value: v,
          itemStyle: { color: colors[i], borderRadius: [6, 6, 0, 0] }
        })),
        barWidth: '45%',
        label: {
          show: true,
          position: 'top',
          formatter: '¥{c}',
          fontSize: 10,
          fontWeight: 600
        }
      }]
    }, true);

    return instance;
  }

  /** 评论数分组柱状图 */
  function renderCompareReviews(domId, selectedData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const names = selectedData.map(d => d.product);
    const counts = selectedData.map(d => d.review_count || 0);
    const colors = selectedData.map(d => Store.getBrandInfo(d.product).color);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: p => `${p[0].name}<br/>评论数: <b>${p[0].value} 条</b>`
      },
      grid: { left: 30, right: 20, top: 10, bottom: 50 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { rotate: 25, fontSize: 10, interval: 0 }
      },
      yAxis: {
        type: 'value',
        name: '评论数'
      },
      series: [{
        type: 'bar',
        data: counts.map((v, i) => ({
          value: v,
          itemStyle: { color: colors[i], borderRadius: [6, 6, 0, 0] }
        })),
        barWidth: '45%',
        label: {
          show: true,
          position: 'top',
          fontSize: 10,
          fontWeight: 600
        }
      }]
    }, true);

    return instance;
  }

  /** 情感分布分组柱状图 */
  function renderCompareSentiment(domId, selectedData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const names = selectedData.map(d => d.product);
    const posData = selectedData.map(d => d.sentiment_distribution.positive || 0);
    const neuData = selectedData.map(d => d.sentiment_distribution.neutral || 0);
    const negData = selectedData.map(d => d.sentiment_distribution.negative || 0);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: params => {
          let s = `<b>${params[0].name}</b><br/>`;
          params.forEach(p => { s += `${p.marker} ${p.seriesName}: ${p.value} 条<br/>`; });
          return s;
        }
      },
      legend: {
        data: ['好评', '中评', '差评'],
        bottom: 0,
        textStyle: { fontSize: 11 }
      },
      grid: { left: 30, right: 20, top: 10, bottom: 40 },
      xAxis: {
        type: 'category',
        data: names,
        axisLabel: { rotate: 20, fontSize: 10, interval: 0 }
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: '{value} 条' }
      },
      series: [
        {
          name: '好评',
          type: 'bar',
          data: posData,
          itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] },
          barWidth: '40%',
          barGap: '15%'
        },
        {
          name: '中评',
          type: 'bar',
          data: neuData,
          itemStyle: { color: '#f59e0b' }
        },
        {
          name: '差评',
          type: 'bar',
          data: negData,
          itemStyle: { color: '#ef4444' }
        }
      ]
    }, true);

    return instance;
  }

  /** 优点雷达叠加图 */
  function renderCompareRadar(domId, selectedData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    const dims = ['穿墙能力强', '运行稳定', '网速快', '安装简单', '性价比高'];
    const allVals = selectedData.flatMap(d => dims.map(dim => d.positive_features[dim] || 0));
    const maxVal = Math.max(...allVals, 1);

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'item',
        formatter: p => `${p.seriesName}<br/>${p.name}: <b>${p.value} 条</b>`
      },
      legend: {
        data: selectedData.map(d => d.product),
        bottom: 0,
        textStyle: { fontSize: 10 },
        type: 'scroll'
      },
      radar: {
        center: ['50%', '48%'],
        radius: '60%',
        indicator: dims.map(d => ({
          name: d,
          max: Math.ceil(maxVal * 1.4)
        })),
        axisName: { fontSize: 10 },
        shape: 'polygon'
      },
      series: [{
        type: 'radar',
        data: selectedData.map(d => {
          const info = Store.getBrandInfo(d.product);
          return {
            name: d.product,
            value: dims.map(dim => d.positive_features[dim] || 0),
            areaStyle: { color: info.color, opacity: 0.08 },
            lineStyle: { color: info.color, width: 2 },
            itemStyle: { color: info.color },
            symbol: 'circle',
            symbolSize: 5
          };
        })
      }]
    }, true);

    return instance;
  }

  /** 问题对比分组柱状图 */
  function renderCompareIssues(domId, selectedData) {
    const instance = getOrCreate(domId);
    if (!instance) return;

    // 收集所有 issue 类别
    const allIssues = new Set();
    selectedData.forEach(d => {
      Object.keys(d.issue_counts || {}).forEach(k => allIssues.add(k));
    });
    const issueNames = [...allIssues];

    instance.setOption({
      ...TEXT_STYLE,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: params => {
          let s = `<b>${params[0].name}</b><br/>`;
          params.forEach(p => { s += `${p.marker} ${p.seriesName}: ${p.value} 条<br/>`; });
          return s;
        }
      },
      legend: {
        data: selectedData.map(d => d.product),
        bottom: 0,
        textStyle: { fontSize: 10 },
        type: 'scroll'
      },
      grid: { left: 100, right: 30, top: 10, bottom: 50 },
      xAxis: {
        type: 'category',
        data: issueNames,
        axisLabel: { rotate: 20, fontSize: 10, interval: 0 }
      },
      yAxis: {
        type: 'value',
        name: '提及次数'
      },
      series: selectedData.map(d => {
        const info = Store.getBrandInfo(d.product);
        return {
          name: d.product,
          type: 'bar',
          data: issueNames.map(iss => (d.issue_counts || {})[iss] || 0),
          itemStyle: {
            color: info.color,
            borderRadius: [4, 4, 0, 0],
            opacity: 0.85
          },
          barWidth: `${Math.min(60, 100 / selectedData.length - 5)}%`,
          barGap: '5%',
          emphasis: { itemStyle: { opacity: 1 } }
        };
      })
    }, true);

    return instance;
  }

  /** 清除某个容器中的图表 */
  function disposeContainer(domId) {
    const dom = document.getElementById(domId);
    if (!dom) return;
    const instance = echarts.getInstanceByDom(dom);
    if (instance) {
      const idx = instances.indexOf(instance);
      if (idx > -1) instances.splice(idx, 1);
      instance.dispose();
    }
  }

  // ---- 公开接口 ----
  return {
    disposeAll,
    resizeAll,
    disposeContainer,
    renderOverviewPrice,
    renderOverviewSentiment,
    renderDetailDonut,
    renderDetailRadar,
    renderDetailKeywords,
    renderDetailIssues,
    renderComparePrice,
    renderCompareReviews,
    renderCompareSentiment,
    renderCompareRadar,
    renderCompareIssues
  };
})();
