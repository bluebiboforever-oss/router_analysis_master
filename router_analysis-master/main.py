"""
main.py
WiFi6路由器评价分析系统 - 爬虫主入口
"""

import argparse
import logging
import time
import random
import re

from src.zol_scraper import ZOLScraper
from src.data_storage import DataStorage

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ================= 目标京东对标产品列表 =================
TARGET_MODELS = [
    "华硕 RT-BE88U",
    "华为 AX3",
    "华为 AX6new",
    "小米 AX3000T",
    "小米 路由器4A千兆版",
    "中兴 AX3000巡天版",
    "中兴 问天BE7200Pro+"
]


class RouterAnalysis:
    """路由器评价分析主类"""

    def __init__(self, output_dir: str = "data"):
        self.storage = DataStorage(output_dir)
        self.zol_scraper = ZOLScraper()

    def run(self, reviews_per_product: int = 1000):
        logger.info("=" * 50)
        logger.info("WiFi6路由器评价分析系统 - 定向型号数据采集 ")
        logger.info("=" * 50)

        max_pages = max(1, reviews_per_product // 10)

        logger.info("\n[1/4] 正在从ZOL列表页抓取完整的产品池...")
        raw_products = self.zol_scraper.search_products(max_products=150, include_all=True)

        logger.info(f"列表页抓取完毕，共获取到 {len(raw_products)} 个产品。开始本地智能匹配目标型号...")
        zol_products = []

        def clean_str(s):
            return re.sub(r'[\s\-\(\)（）\+\x00-\x1F\x7F]', '', s).lower()

        for target in TARGET_MODELS:
            matched_product = None
            t_clean = clean_str(target)

            for p in raw_products:
                p_clean = clean_str(p['name'])
                if t_clean == p_clean or t_clean in p_clean:
                    if "pro" in p_clean and "pro" not in t_clean:
                        continue
                    matched_product = p
                    break

            if matched_product:
                logger.info(
                    f"  -> 成功为【{target}】匹配到 ZOL 产品: {matched_product['name']} (ID: {matched_product['product_id']})")
                prod_copy = matched_product.copy()
                prod_copy['target_model'] = target
                zol_products.append(prod_copy)
            else:
                logger.warning(f"  -> 警告: 未能在 ZOL 产品池中找到符合【{target}】的型号")

        logger.info("\n[2/4] 跳过详细参数步骤...")

        logger.info(f"\n[3/4] 开始获取产品评论 (每个产品目标: {reviews_per_product} 条，翻页: {max_pages} 页)...")
        all_reviews = []

        for p in zol_products:
            pid = p['product_id']
            pname = p['name']
            logger.info(f"正在爬取评论: {pname} ...")

            reviews = self.zol_scraper.get_product_reviews(pid, max_pages=max_pages)

            for r in reviews:
                r['target_model'] = p['target_model']

            p['review_count'] = len(reviews)
            all_reviews.extend(reviews)
            logger.info(f"   -> 该产品实际成功获取到 {len(reviews)} 条评论")

            time.sleep(random.uniform(0.5, 1.2))

        logger.info("\n[4/4] 保存数据...")
        self.storage.save_products_csv(zol_products, 'products.csv')
        self.storage.save_reviews_csv(all_reviews, 'reviews.csv')
        self.storage.save_json({'products': zol_products, 'reviews': all_reviews}, 'all_data.json')

        logger.info("\n" + "=" * 50)
        logger.info(f"数据采集完成!")
        logger.info(f"成功匹配产品数量: {len(zol_products)} / {len(TARGET_MODELS)}")
        logger.info(f"累计采集评论总数量: {len(all_reviews)} 条")
        logger.info("=" * 50)

        return zol_products, all_reviews


def main():
    parser = argparse.ArgumentParser(description='WiFi6路由器评价分析系统')
    parser.add_argument('--output', default='data', help='输出目录')
    args = parser.parse_args()

    analyzer = RouterAnalysis(output_dir=args.output)
    analyzer.run(reviews_per_product=1000)


if __name__ == '__main__':
    main()