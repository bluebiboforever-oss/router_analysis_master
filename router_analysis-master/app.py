# app.py
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from src.data_analysis import RouterAnalyzer
import os

app = Flask(__name__)
CORS(app)

# 初始化分析器
analyzer = RouterAnalyzer()
analyzer.load_data()
analysis_results = analyzer.analyze_all_products()
# 生成词云图片
analyzer.generate_wordclouds()

# 价格数据
price_map = analyzer.get_price_map()

# 静态词云文件路径
STATIC_DIR = "static/wordclouds"


@app.route('/api/products', methods=['GET'])
def get_products():
    """返回所有产品列表，附带价格"""
    products = []
    for name in analysis_results.keys():
        products.append({
            'name': name,
            'price': price_map.get(name)
        })
    return jsonify({'products': products})


@app.route('/api/summary', methods=['GET'])
def get_summary():
    """返回所有产品总览，含价格"""
    summary = []
    for product, data in analysis_results.items():
        summary.append({
            'product': product,
            'price': price_map.get(product),
            'review_count': data['review_count'],
            'strengths': data['summary']['strengths'],
            'weaknesses': data['summary']['weaknesses']
        })
    return jsonify({'summary': summary})


@app.route('/api/product/<product_name>', methods=['GET'])
def get_product_detail(product_name):
    """返回某个产品的详细分析结果，含价格、情感分布、优点维度"""
    if product_name not in analysis_results:
        return jsonify({'error': 'Product not found'}), 404

    raw_data = analysis_results[product_name]

    # 深拷贝，避免修改原数据
    data = dict(raw_data)

    # 转换关键词格式
    data['top_positive_keywords'] = [
        {'word': w, 'count': c}
        for w, c in data['top_positive_keywords']
    ]
    data['top_negative_keywords'] = [
        {'word': w, 'count': c}
        for w, c in data['top_negative_keywords']
    ]

    # 价格
    data['price'] = price_map.get(product_name)

    # 情感分布（正/中/负评论数量）
    data['sentiment_distribution'] = analysis_results[product_name]['sentiment_distribution']

    # 优点维度命中数
    data['positive_features'] = analysis_results[product_name]['positive_features']

    return jsonify(data)


@app.route('/api/sentiment/<product_name>', methods=['GET'])
def get_sentiment(product_name):
    """返回某产品的情感分布（正/中/负评论数量）"""
    if product_name not in analysis_results:
        return jsonify({'error': 'Product not found'}), 404

    dist = analysis_results[product_name]['sentiment_distribution']
    return jsonify({
        'product': product_name,
        'positive': dist['positive'],
        'neutral': dist['neutral'],
        'negative': dist['negative'],
        'total': dist['positive'] + dist['neutral'] + dist['negative']
    })


@app.route('/api/wordcloud/<product_name>/<sentiment>', methods=['GET'])
def get_wordcloud(product_name, sentiment):
    """返回词云图片文件"""
    safe_product = product_name.replace('/', '_').replace(' ', '_')
    filename = f"{safe_product}_{sentiment}.png"
    filepath = os.path.join(STATIC_DIR, filename)
    if not os.path.exists(filepath):
        return jsonify({'error': 'Wordcloud not found'}), 404
    return send_from_directory(STATIC_DIR, filename, mimetype='image/png')


@app.route('/api/compare', methods=['GET'])
def compare_products():
    """产品横向对比：价格、评论数、主要优缺点、问题分布"""
    compare = []
    for product, data in analysis_results.items():
        issue_counts = {
            issue: info['count']
            for issue, info in data['issue_analysis'].items()
        }

        # 从 relative_advantages 中筛选真正突出的优势（等级为 "极强" 或 "很强"）
        rel_adv = data['relative_advantages']
        strong_strengths = [
            feature for feature, info in rel_adv.items()
            if info['level'] in ('极强', '很强')
        ]
        # 如果没有极强/很强，则降级使用 "明显" 的优势
        if not strong_strengths:
            strong_strengths = [
                feature for feature, info in rel_adv.items()
                if info['level'] == '明显'
            ]

        compare.append({
            'product': product,
            'price': price_map.get(product),
            'review_count': data['review_count'],
            'strengths': strong_strengths,
            'weaknesses': data['summary']['weaknesses'],
            'positive_features': data['positive_features'],
            'issue_counts': issue_counts,
            'sentiment_distribution': data['sentiment_distribution']
        })
    return jsonify({'compare': compare})
@app.route('/')
def index():
    """返回前端首页"""
    return send_from_directory('static', 'index.html')

@app.route('/static/<path:filename>')
def static_files(filename):
    """返回静态资源文件（CSS、JS 等）"""
    return send_from_directory('static', filename)


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)