"""
data_analysis.py
路由器评论主题分析系统
全量 LLM 分析
"""

import json
import re
import time
import os
import random
from pathlib import Path
from collections import Counter
from math import log

import pandas as pd
from openai import OpenAI


# =========================================================
# 千问配置
# =========================================================

QWEN_CLIENT = OpenAI(
    api_key="sk-4ece6c7b9674407db5a120ef4e6bafe5",
    base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
)
QWEN_MODEL_ZOL = "qwen3.6-plus"
QWEN_MODEL_JD  = "qwen3.7-plus"
THINKING_OFF     = {"enable_thinking": False}
THINKING_MINIMAL = {"enable_thinking": True, "thinking_budget": 512}


# =========================================================
# 无效评论特征
# =========================================================

# 精确匹配
INVALID_EXACT = {
    '此用户未填写评价内容', '用户未填写评价内容', '未填写评价内容',
    '该用户未填写评价内容', '此用户没有填写评价内容',
    '默认好评', '系统默认好评', '五星好评', '好评', '不错',
    '还可以', '还不错', '挺好的', '非常好', '很好', '挺不错',
    '物流快', '发货快', '快递快', '挺好', '好用', '满意',
}

# 包含匹配
INVALID_CONTAINS = [
    '未填写', '默认好评', '系统好评',
]

# 最短有效长度
MIN_VALID_LEN = 10


# =========================================================
# 优点主题
# =========================================================

POSITIVE_FEATURES = {
    '穿墙能力强': ['穿墙强', '穿墙好', '覆盖广', '全屋覆盖', '信号强', '穿墙'],
    '运行稳定':   ['稳定', '不断流', '不卡', '流畅', '稳定运行'],
    '网速快':     ['速度快', '低延迟', '延迟低', '千兆', '测速快', '网速快'],
    '安装简单':   ['安装简单', '安装方便', '配置简单', '设置简单', '操作简单'],
    '性价比高':   ['性价比高', '便宜', '划算', '性价比', '值得购买'],
}


# =========================================================
# 问题主题
# =========================================================

ISSUE_NAMES = [
    '断网掉线', '网速不稳定', '发热严重',
    '固件问题', '售后服务差', '价格波动', '做工问题',
]


# =========================================================
# 相对优势等级
# =========================================================

def get_advantage_level(ratio):
    if ratio >= 0.25: return '极强'
    if ratio >= 0.18: return '很强'
    if ratio >= 0.10: return '明显'
    if ratio >= 0.05: return '一般'
    return '较弱'


# =========================================================
# 主分析类
# =========================================================

class RouterAnalyzer:

    def __init__(self, data_dir='data'):
        self.data_dir = Path(data_dir)
        self.product_name_map = {
            '华硕RT-BE88U':    '华硕 RT-BE88U',
            '华为AX3':         '华为 AX3',
            '华为AX6new':      '华为 AX6 new',
            '小米AX3000T':     '小米 AX3000T',
            '小米路由器4A千兆版': '小米 路由器4A千兆版',
            '中兴AX3000巡天版':  '中兴 AX3000巡天版',
            '中兴问天BE7200Pro+': '中兴 问天BE7200Pro+',
        }
        self.df = None
        self._price_map = {}

    # =====================================================
    # 无效评论过滤
    # =====================================================

    def is_invalid_review(self, content):
        if not content:
            return True
        content = str(content).strip()
        # 长度太短
        if len(content) < MIN_VALID_LEN:
            return True
        # 精确匹配
        if content in INVALID_EXACT:
            return True
        # 模糊匹配：含有无效特征词且偏短
        if len(content) < 15 and any(w in content for w in INVALID_CONTAINS):
            return True
        return False

    # =====================================================
    # 产品名标准化
    # =====================================================

    def normalize_product_name(self, name):
        if not name:
            return None
        clean = re.sub(r'[\s\-\+]', '', name)
        for raw, std in self.product_name_map.items():
            raw_clean = re.sub(r'[\s\-\+]', '', raw)
            if raw_clean in clean or clean in raw_clean:
                return std
        return name

    # =====================================================
    # LLM
    # =====================================================

    ISSUE_CODE_MAP = {
        '1': '断网掉线',    '2': '网速不稳定', '3': '发热严重',
        '4': '固件问题',    '5': '售后服务差',  '6': '价格波动',
        '7': '做工问题',
    }
    ISSUE_PROMPT_LIST = (
        "1=断网掉线 2=网速不稳定 3=发热严重 4=固件问题 "
        "5=售后服务差 6=价格波动 7=做工问题"
    )

    def _parse_batch_output(self, output, batch_size, with_sentiment):
        lines = [l.strip() for l in output.split('\n') if l.strip()]
        results = []
        for line in lines:
            parts = line.split('|')
            if with_sentiment:
                if len(parts) < 3:
                    continue
                raw_sent = parts[1].strip().lower()
                sentiment = (
                    'positive' if raw_sent == 'pos' else
                    'negative' if raw_sent == 'neg' else 'neutral'
                )
                kw_part    = parts[2].strip()
                issue_part = parts[3].strip() if len(parts) >= 4 else ''
            else:
                if len(parts) < 2:
                    continue
                sentiment  = None
                kw_part    = parts[1].strip()
                issue_part = parts[2].strip() if len(parts) >= 3 else ''

            keywords = [
                k.strip() for k in kw_part.split(',')
                if k.strip() and len(k.strip()) >= 2
            ]
            issues = [
                self.ISSUE_CODE_MAP[c.strip()]
                for c in issue_part.split(',')
                if c.strip() in self.ISSUE_CODE_MAP
            ]
            results.append({'sentiment': sentiment, 'keywords': keywords, 'issues': issues})

        default = {'sentiment': 'neutral' if with_sentiment else None, 'keywords': [], 'issues': []}
        while len(results) < batch_size:
            results.append(dict(default))
        return results[:batch_size]

    def llm_batch_analyze(self, texts, with_sentiment=True, batch_size=30):

        model = QWEN_MODEL_ZOL if with_sentiment else QWEN_MODEL_JD

        KW_RULE = (
            "2~3个概括用户核心观点的中文短语，必须是具体优点或缺点描述（如'穿墙强'/'频繁断网'/'散热好'）。\n"
            "   严格禁止输出：用户/内容/评价/填写/及时/不错/还行/感觉/有点/一般/"
            "什么/知道/不好/不要/还是/的/了 等无意义词或口语碎片。"
        )

        if with_sentiment:
            system_prompt = (
                "你是路由器评论分析助手。对每条评论同时完成3件事：\n"
                f"1. 情感：pos/neu/neg\n"
                "   规则：转折句（'虽然断网但整体稳定'/'发热量低'/'定时重启后解决了'）算pos\n"
                f"2. 关键词：{KW_RULE}\n"
                "3. 问题编号：用户真实投诉的问题编号，无则留空\n"
                "   注意：'发热量低/不发热/散热好'不算发热问题；'以前断网'不算当前问题\n"
                f"   {self.ISSUE_PROMPT_LIST}\n\n"
                "严格按格式输出，每条一行，竖线分隔：\n"
                "序号|情感|关键词(逗号分隔)|问题编号(逗号分隔)\n"
                "例：1|pos|信号强,穿墙好|\n"
                "例：2|neg|频繁断网,客服态度差|1,5\n"
                "例：3|pos|安装简单,性价比高|\n"
            )
        else:
            system_prompt = (
                "你是路由器评论分析助手。对每条评论同时完成2件事：\n"
                f"1. 关键词：{KW_RULE}\n"
                "2. 问题编号：用户真实投诉的问题编号，无则留空\n"
                "   注意：'发热量低/不发热/散热好'不算发热问题；'以前断网'不算当前问题\n"
                f"   {self.ISSUE_PROMPT_LIST}\n\n"
                "严格按格式输出，每条一行，竖线分隔：\n"
                "序号|关键词(逗号分隔)|问题编号(逗号分隔)\n"
                "例：1|信号强,穿墙好|\n"
                "例：2|频繁断网,客服态度差|1,5\n"
            )

        results = []
        total = len(texts)
        tag = f"ZOL三合一({model})" if with_sentiment else f"京东二合一({model})"

        for i in range(0, total, batch_size):
            batch = texts[i: i + batch_size]
            numbered = '\n'.join(f'{j+1}. {t[:200]}' for j, t in enumerate(batch))
            try:
                resp = QWEN_CLIENT.chat.completions.create(
                    model=model,
                    messages=[
                        {'role': 'system', 'content': system_prompt},
                        {'role': 'user',   'content': numbered},
                    ],
                    max_tokens=800,
                    temperature=0,
                    extra_body=THINKING_MINIMAL if with_sentiment else THINKING_OFF,
                )
                output = resp.choices[0].message.content.strip()
                results.extend(self._parse_batch_output(output, len(batch), with_sentiment))
            except Exception as e:
                print(f'[千问API错误] {tag} batch {i//batch_size+1}: {e}')
                default = {'sentiment': 'neutral' if with_sentiment else None, 'keywords': [], 'issues': []}
                results.extend([dict(default)] * len(batch))

            if i + batch_size < total:
                time.sleep(0.3)
            print(f'[{tag}] {min(i+batch_size, total)}/{total} 条完成')

        return results

    # =====================================================
    # 加载数据
    # =====================================================

    CACHE_FILE = 'data/llm_cache.json'

    def load_data(self):
        # -------------------------------------------------------
        # 直接读取，跳过 LLM 调用
        # -------------------------------------------------------
        cache_path = Path(self.CACHE_FILE)
        if cache_path.exists():
            print(f'[缓存] 读取 {self.CACHE_FILE}，跳过 LLM 分析')
            with open(cache_path, 'r', encoding='utf-8') as f:
                all_reviews = json.load(f)
            self.df = pd.DataFrame(all_reviews)
            self._load_prices()
            print(f'成功加载评论: {len(self.df)} 条（来自缓存）')
            return self.df

        all_reviews = []

        # --- ZOL ---
        reviews_csv = self.data_dir / 'reviews.csv'
        if reviews_csv.exists():
            df = pd.read_csv(reviews_csv, encoding='utf-8-sig')
            for _, row in df.iterrows():
                content = str(row.get('content', '')).strip()
                if self.is_invalid_review(content):
                    continue
                product = self.normalize_product_name(str(row.get('target_model', '')))
                if not product:
                    continue
                all_reviews.append({
                    'source': 'zol', 'product': product, 'content': content,
                    'sentiment': None, 'sentiment_score': 0.5,
                    'llm_keywords': [], 'llm_issues': [],
                })

        # --- 京东 ---
        jd_dir = self.data_dir / 'jd_reviews'
        if jd_dir.exists():
            for file in jd_dir.glob('*.json'):
                filename = file.stem
                if '好评' in filename:
                    sentiment, product_raw = 'positive', filename.replace('好评', '')
                elif '差评' in filename:
                    sentiment, product_raw = 'negative', filename.replace('差评', '')
                else:
                    continue
                product = self.normalize_product_name(product_raw)
                try:
                    with open(file, 'r', encoding='utf-8') as f:
                        data = json.load(f)
                    reviews = data if isinstance(data, list) else data.get('comments', [])
                    for item in reviews:
                        content = str(item.get('review_text') or item.get('content') or '').strip()
                        if self.is_invalid_review(content):
                            continue
                        all_reviews.append({
                            'source': 'jd', 'product': product, 'content': content,
                            'sentiment': sentiment, 'sentiment_score': 0.5,
                            'llm_keywords': [], 'llm_issues': [],
                        })
                except Exception as e:
                    print(f'读取失败: {file} -> {e}')

        # --- ZOL LLM ---
        zol_idx = [i for i, r in enumerate(all_reviews) if r['source'] == 'zol']
        if zol_idx:
            texts = [all_reviews[i]['content'] for i in zol_idx]
            print(f'[ZOL分析] 共 {len(texts)} 条，使用 {QWEN_MODEL_ZOL}...')
            for idx, res in zip(zol_idx, self.llm_batch_analyze(texts, with_sentiment=True)):
                label = res['sentiment']
                all_reviews[idx].update({
                    'sentiment': label,
                    'sentiment_score': 0.8 if label=='positive' else 0.2 if label=='negative' else 0.5,
                    'llm_keywords': res['keywords'],
                    'llm_issues':   res['issues'],
                })
            print('[ZOL分析] 完成')

        # --- 京东 LLM ---
        jd_idx = [i for i, r in enumerate(all_reviews) if r['source'] == 'jd']
        if jd_idx:
            texts = [all_reviews[i]['content'] for i in jd_idx]
            print(f'[京东分析] 共 {len(texts)} 条，使用 {QWEN_MODEL_JD}...')
            for idx, res in zip(jd_idx, self.llm_batch_analyze(texts, with_sentiment=False)):
                all_reviews[idx].update({
                    'llm_keywords': res['keywords'],
                    'llm_issues':   res['issues'],
                })
            print('[京东分析] 完成')

        self.df = pd.DataFrame(all_reviews)
        self._load_prices()

        # -------------------------------------------------------
        # 保存缓存，下次直接读取无需再调 LLM
        # -------------------------------------------------------
        try:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            with open(cache_path, 'w', encoding='utf-8') as f:
                json.dump(all_reviews, f, ensure_ascii=False, indent=2)
            print(f'[缓存] 已保存到 {self.CACHE_FILE}')
        except Exception as e:
            print(f'[缓存] 保存失败: {e}')

        print(f'成功加载评论: {len(self.df)} 条')
        return self.df

    # =====================================================
    # 价格加载
    # =====================================================

    def _load_prices(self):
        prices_csv = self.data_dir / 'products.csv'
        if not prices_csv.exists():
            print('未找到 products.csv，价格数据不可用')
            return
        df = pd.read_csv(prices_csv, encoding='utf-8-sig')
        for _, row in df.iterrows():
            product = self.normalize_product_name(str(row.get('target_model', '')).strip())
            price = row.get('price')
            if product and price is not None:
                self._price_map[product] = int(price)

    def get_price_map(self):
        return self._price_map

    # =====================================================
    # 文本清洗
    # =====================================================

    def clean_text(self, text):
        if not text:
            return ''
        text = re.sub(r'\d{4}年\d{1,2}月\d{1,2}日', '', text)
        text = re.sub(r'\d{4}-\d{1,2}-\d{1,2}', '', text)
        for g in ['发表于', '评论', '全部评论', '有用', '回复', '展开', '收起', '晒单', '追评']:
            text = text.replace(g, '')
        return re.sub(r'\s+', ' ', text).strip()

    # =====================================================
    # 关键词提取
    # =====================================================

    def extract_keywords(self, product, sentiment='positive', top_n=15):
        sub = self.df[
            (self.df['product'] == product) &
            (self.df['sentiment'] == sentiment)
        ]
        all_words = []
        for _, row in sub.iterrows():
            kw = row.get('llm_keywords')
            if isinstance(kw, list):
                all_words.extend(kw)
        return Counter(all_words).most_common(top_n)

    # =====================================================
    # 优点维度分析
    # =====================================================

    def analyze_positive_features(self, product):
        sub = self.df[
            (self.df['product'] == product) &
            (self.df['sentiment'] == 'positive')
        ]
        result = {}
        for feature_name, keywords in POSITIVE_FEATURES.items():
            count = 0
            for _, row in sub.iterrows():
                kw_list = row.get('llm_keywords') or []
                # 关键词短语中含有特征词即命中
                if any(any(fk in kw for fk in keywords) for kw in kw_list):
                    count += 1
            result[feature_name] = count
        return result

    # =====================================================
    # 相对优势分析
    # =====================================================

    def analyze_relative_advantages(self, product):
        total = len(self.df[self.df['product'] == product])
        if total == 0:
            return {}
        return {
            feature: {
                'count': count,
                'ratio': round(count / total, 4),
                'percentage': round(count / total * 100, 2),
                'level': get_advantage_level(count / total),
            }
            for feature, count in self.analyze_positive_features(product).items()
        }

    # =====================================================
    # 问题分析
    # =====================================================

    def analyze_issues(self, product):
        sub = self.df[self.df['product'] == product]
        issue_result = {name: {'count': 0, 'examples': []} for name in ISSUE_NAMES}
        for _, row in sub.iterrows():
            for issue_name in (row.get('llm_issues') or []):
                if issue_name in issue_result:
                    issue_result[issue_name]['count'] += 1
                    if len(issue_result[issue_name]['examples']) < 3:
                        issue_result[issue_name]['examples'].append(row['content'])
        return issue_result

    # =====================================================
    # 情感分布
    # =====================================================

    def get_sentiment_distribution(self, product):
        counts = self.df[self.df['product'] == product]['sentiment'].value_counts().to_dict()
        return {
            'positive': counts.get('positive', 0),
            'neutral':  counts.get('neutral',  0),
            'negative': counts.get('negative', 0),
        }

    # =====================================================
    # 自动总结
    # =====================================================

    def generate_summary(self, product):
        review_count = len(self.df[self.df['product'] == product])
        if review_count == 0:
            return {'strengths': [], 'weaknesses': []}
        pos_features = self.analyze_positive_features(product)
        issues       = self.analyze_issues(product)
        return {
            'strengths':  [f for f, c in pos_features.items() if c / review_count >= 0.03],
            'weaknesses': [n for n, d in issues.items()        if d['count'] / review_count >= 0.01],
        }

    # =====================================================
    # 全产品分析
    # =====================================================

    def analyze_all_products(self):
        results = {}
        for product in self.df['product'].unique():
            results[product] = {
                'review_count':          len(self.df[self.df['product'] == product]),
                'top_positive_keywords': self.extract_keywords(product, 'positive'),
                'top_negative_keywords': self.extract_keywords(product, 'negative'),
                'issue_analysis':        self.analyze_issues(product),
                'summary':               self.generate_summary(product),
                'positive_features':     self.analyze_positive_features(product),
                'relative_advantages':   self.analyze_relative_advantages(product),
                'sentiment_distribution': self.get_sentiment_distribution(product),
            }
        return results

    # =====================================================
    # 产品总览
    # =====================================================

    def get_summary(self):
        return [
            {
                'product':      product,
                'review_count': data['review_count'],
                'strengths':    data['summary']['strengths'],
                'weaknesses':   data['summary']['weaknesses'],
            }
            for product, data in self.analyze_all_products().items()
        ]

    # =====================================================
    # 词云生成
    # =====================================================

    def generate_wordclouds(
            self,
            output_dir="static/wordclouds",
            font_path=None
    ):

        from wordcloud import WordCloud
        import matplotlib.pyplot as plt
        import numpy as np
        from PIL import Image
        from collections import Counter
        from math import log
        import random
        import os

        if font_path is None:

            candidates = [

                "C:/Windows/Fonts/msyh.ttc",
                "C:/Windows/Fonts/simhei.ttf",
                "C:/Windows/Fonts/simsun.ttc",

                "/System/Library/Fonts/PingFang.ttc",

                "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc"
            ]

            for c in candidates:

                if os.path.exists(c):
                    font_path = c
                    break

        if not font_path:
            raise Exception("未找到中文字体，请手动指定 font_path")

        os.makedirs(output_dir, exist_ok=True)

        BRAND_COLORS = {

            '华硕': {
                'positive': [
                    '#2563eb',
                    '#3b82f6',
                    '#6366f1',
                    '#8b5cf6',
                    '#06b6d4'
                ],

                'negative': [
                    '#7f1d1d',
                    '#991b1b',
                    '#dc2626',
                    '#ef4444'
                ]
            },

            '华为': {

                'positive': [
                    '#0284c7',
                    '#0ea5e9',
                    '#38bdf8',
                    '#0369a1'
                ],

                'negative': [
                    '#b91c1c',
                    '#dc2626',
                    '#ef4444'
                ]
            },

            '小米': {

                'positive': [
                    '#ea580c',
                    '#f97316',
                    '#fb923c',
                    '#fdba74'
                ],

                'negative': [
                    '#9a3412',
                    '#c2410c',
                    '#dc2626'
                ]
            },

            '中兴': {

                'positive': [
                    '#0f766e',
                    '#14b8a6',
                    '#06b6d4',
                    '#0891b2'
                ],

                'negative': [
                    '#991b1b',
                    '#b91c1c',
                    '#dc2626'
                ]
            }
        }

        positive_mask = None
        negative_mask = None

        positive_mask_path = "static/masks/router_mask.png"
        negative_mask_path = "static/masks/bad_mask.png"

        try:

            if os.path.exists(positive_mask_path):
                _arr = np.array(Image.open(positive_mask_path).convert('L'))

                positive_mask = np.where(_arr <= 128, 0, 255).astype(np.uint8)

            if os.path.exists(negative_mask_path):
                _arr = np.array(Image.open(negative_mask_path).convert('L'))
                negative_mask = np.where(_arr <= 128, 0, 255).astype(np.uint8)

        except Exception as e:

            print("mask 加载失败:", e)

            positive_mask = None
            negative_mask = None

        for product in self.df['product'].unique():

            brand = '华为'

            for b in BRAND_COLORS.keys():

                if b in product:
                    brand = b
                    break

            for sentiment in ('positive', 'negative'):

                sub = self.df[
                    (self.df['product'] == product)
                    &
                    (self.df['sentiment'] == sentiment)
                    ]

                if sub.empty:
                    continue


                word_freq = Counter()
                for kw_list in sub['llm_keywords']:
                    if isinstance(kw_list, list):
                        word_freq.update(kw_list)

                if not word_freq:
                    continue


                word_freq = Counter({
                    k: log(v + 1) for k, v in word_freq.items()
                })

                if not word_freq:
                    continue

                if sentiment == 'positive':
                    bg_color = "#f8fafc"
                    contour_color = "#3b82f6"
                    mask = positive_mask
                else:
                    bg_color = "#fff7f7"
                    contour_color = "#dc2626"
                    mask = negative_mask

                color_pool = BRAND_COLORS[brand][sentiment]

                def color_func(*args, **kwargs):
                    return random.choice(color_pool)

                wc = WordCloud(
                    font_path=font_path,
                    width=1000,
                    height=1000,
                    background_color=bg_color,
                    mask=mask,
                    max_words=2000,
                    max_font_size=80,
                    min_font_size=2,
                    random_state=42,
                    collocations=False,
                    prefer_horizontal=0.9,
                    margin=1,
                    scale=3,
                    repeat=True,
                ).generate_from_frequencies(word_freq)

                wc.recolor(color_func=color_func)

                safe_name = (
                    product
                    .replace('/', '_')
                    .replace(' ', '_')
                )

                filename = f"{safe_name}_{sentiment}.png"

                filepath = os.path.join(
                    output_dir,
                    filename
                )

                plt.figure(figsize=(14, 10))

                plt.imshow(
                    wc,
                    interpolation='bilinear'
                )

                plt.axis('off')

                plt.tight_layout()

                plt.savefig(
                    filepath,
                    dpi=300,
                    bbox_inches='tight'
                )

                plt.close()

                print(f"[词云生成] {filepath}")
