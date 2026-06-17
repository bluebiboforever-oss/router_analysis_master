"""
data_storage
数据存储模块
支持CSV和JSON格式的数据存储
"""

import csv
import json
import os
import logging
from typing import List, Dict
from datetime import datetime

logger = logging.getLogger(__name__)


class DataStorage:
    """数据存储管理器"""

    def __init__(self, output_dir: str = "data"):
        self.output_dir = output_dir
        os.makedirs(output_dir, exist_ok=True)

    def save_products_csv(self, products: List[Dict], filename: str = None) -> str:
        """保存产品数据到CSV"""
        if not filename:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"products_{timestamp}.csv"

        filepath = os.path.join(self.output_dir, filename)

        if not products:
            logger.warning("没有产品数据可保存")
            return filepath


        fieldnames = ['platform', 'product_id', 'name', 'price', 'link', 'target_model', 'review_count']

        with open(filepath, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
            writer.writeheader()
            writer.writerows(products)

        logger.info(f"产品数据已保存到: {filepath}")
        return filepath

    def save_reviews_csv(self, reviews: List[Dict], filename: str = None) -> str:
        """保存评论数据到CSV"""
        if not filename:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"reviews_{timestamp}.csv"

        filepath = os.path.join(self.output_dir, filename)

        if not reviews:
            logger.warning("没有评论数据可保存")
            return filepath


        fieldnames = ['platform', 'product_id', 'user', 'content', 'time', 'target_model']

        try:
            with open(filepath, 'w', newline='', encoding='utf-8-sig') as f:
                writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
                writer.writeheader()
                writer.writerows(reviews)
            logger.info(f"评论数据已保存到: {filepath}")
        except PermissionError:
            alt_filename = filename.replace('.csv', '_new.csv')
            alt_filepath = os.path.join(self.output_dir, alt_filename)
            with open(alt_filepath, 'w', newline='', encoding='utf-8-sig') as f:
                writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
                writer.writeheader()
                writer.writerows(reviews)
            logger.warning(f"原文件被占用，评论数据已保存到: {alt_filepath}")
            filepath = alt_filepath

        return filepath

    def save_json(self, data: Dict, filename: str) -> str:
        """保存数据到JSON"""
        filepath = os.path.join(self.output_dir, filename)

        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

        logger.info(f"数据已保存到: {filepath}")
        return filepath

    def load_json(self, filename: str) -> Dict:
        """从JSON加载数据"""
        filepath = os.path.join(self.output_dir, filename)

        if not os.path.exists(filepath):
            logger.warning(f"文件不存在: {filepath}")
            return {}

        with open(filepath, 'r', encoding='utf-8') as f:
            return json.load(f)

    def merge_data(self, products_file: str, reviews_file: str, output_file: str = None) -> Dict:
        """
        合并产品和评论数据

        Returns:
            合并后的数据字典
        """
        products = self.load_json(products_file) if products_file.endswith('.json') else {}
        reviews = self.load_json(reviews_file) if reviews_file.endswith('.json') else {}

        if not output_file:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            output_file = f"merged_data_{timestamp}.json"

        merged = {
            'products': products,
            'reviews': reviews,
            'merge_time': datetime.now().isoformat(),
        }

        self.save_json(merged, output_file)
        return merged


if __name__ == '__main__':
    storage = DataStorage()
    print("DataStorage 模块已就绪")