"""
zol_scraper
ZOL（中关村在线）评论爬虫 - Selenium
支持自动加载全部评论（直到无更多）
"""

import re
import logging
import time
from typing import List, Dict, Optional

import requests
from bs4 import BeautifulSoup
from fake_useragent import UserAgent
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException, NoSuchElementException


try:
    from webdriver_manager.chrome import ChromeDriverManager
    from selenium.webdriver.chrome.service import Service
    USE_WEBDRIVER_MANAGER = True
except ImportError:
    USE_WEBDRIVER_MANAGER = False

logger = logging.getLogger(__name__)


class ZOLScraper:

    BASE_URL = "https://detail.zol.com.cn/wireless_router/"

    def __init__(self, headless: bool = True):
        self.session = requests.Session()
        self.ua = UserAgent()
        self.headless = headless
        self.driver = None

    def _init_driver(self):
        options = webdriver.ChromeOptions()
        if self.headless:
            options.add_argument('--headless')
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--disable-gpu')
        options.add_argument(
            'user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        )

        if USE_WEBDRIVER_MANAGER:
            service = Service(ChromeDriverManager().install())
            self.driver = webdriver.Chrome(service=service, options=options)
        else:
            chromedriver_path = r"C:\chromedriver\chromedriver.exe"
            self.driver = webdriver.Chrome(executable_path=chromedriver_path, options=options)

        self.driver.implicitly_wait(5)

    def _get_headers(self) -> Dict:
        return {
            'User-Agent': self.ua.random,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        }

    def search_products(self, max_products: int = 150, include_all: bool = False) -> List[Dict]:
        products = []
        seen_ids = set()

        for page in range(1, 6):
            if len(products) >= max_products:
                break
            try:
                url = self.BASE_URL if page == 1 else f"{self.BASE_URL}{page}.shtml"
                headers = self._get_headers()
                response = self.session.get(url, headers=headers, timeout=15)
                content = response.content.decode('gbk', errors='ignore')
                soup = BeautifulSoup(content, 'lxml')

                product_links = soup.select('a[href*="/wireless_router/index"]')
                if not product_links:
                    break

                for link in product_links:
                    href = link.get('href', '')
                    name = link.get_text(strip=True)
                    id_match = re.search(r'/index(\d+)\.shtml', href)
                    if not id_match:
                        continue
                    product_id = id_match.group(1)
                    if product_id in seen_ids or not name or len(name) < 5:
                        continue

                    seen_ids.add(product_id)

                    if include_all or any(kw in name.lower() for kw in ['wifi6', 'ax', 'be', '6e', '6ghz', '千兆', 'wifi7']):
                        price = self._get_product_price(product_id)
                        products.append({
                            'platform': 'ZOL',
                            'product_id': product_id,
                            'name': name,
                            'price': price,
                            'link': f'https://detail.zol.com.cn/wireless_router/index{product_id}.shtml',
                        })

                    if len(products) >= max_products:
                        break

                logger.info(f"成功扫描第 {page} 页列表，当前产品池总数: {len(products)}")
                time.sleep(0.5)

            except Exception as e:
                logger.error(f"扫描第 {page} 页失败: {e}")
                break

        return products

    def _get_product_price(self, product_id: str) -> str:
        try:
            url = f'https://detail.zol.com.cn/wireless_router/index{product_id}.shtml'
            headers = self._get_headers()
            response = self.session.get(url, headers=headers, timeout=10)
            content = response.content.decode('gbk', errors='ignore')
            soup = BeautifulSoup(content, 'lxml')
            price_elem = soup.select_one('.price-type')
            if price_elem:
                price_text = price_elem.get_text(strip=True)
                price_match = re.search(r'(\d+)', price_text)
                if price_match:
                    return price_match.group(1)
            return ''
        except Exception:
            return ''

    def get_product_specs(self, product_id: str) -> Dict:
        specs = {}
        try:
            url = f'https://detail.zol.com.cn/wireless_router/index{product_id}.shtml'
            headers = self._get_headers()
            response = self.session.get(url, headers=headers, timeout=10)
            content = response.content.decode('gbk', errors='ignore')
            soup = BeautifulSoup(content, 'lxml')
            for table in soup.select('table'):
                for row in table.select('tr'):
                    cells = row.select('td, th')
                    if len(cells) >= 2:
                        key = cells[0].get_text(strip=True)
                        value = cells[1].get_text(strip=True)
                        if key and value and len(key) < 20:
                            specs[key] = value
        except Exception as e:
            logger.warning(f"获取规格失败: {product_id}, {e}")
        return specs

    def get_product_reviews(self, product_id: str, max_pages: int = 20) -> List[Dict]:
        reviews = []
        seen_contents = set()

        prefix = product_id[:4]
        start_url = f"https://detail.zol.com.cn/{prefix}/{product_id}/review.shtml"
        logger.info(f"开始使用浏览器加载评论: {start_url}")

        if not self.driver:
            self._init_driver()

        self.driver.get(start_url)
        wait = WebDriverWait(self.driver, 10)

        try:
            wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, "div.comments-item")))
        except TimeoutException:
            logger.warning("页面加载超时，未找到评论区域")
            return reviews

        last_review_count = 0
        no_increase_count = 0

        for click_idx in range(max_pages):
            soup = BeautifulSoup(self.driver.page_source, 'lxml')
            comment_items = soup.select('div.comments-item')
            if not comment_items:
                break

            new_found = 0
            for item in comment_items:
                review = self._parse_review_item_from_soup(item, product_id)
                if review and review['content'] and len(review['content']) >= 5:
                    if review['content'] not in seen_contents:
                        seen_contents.add(review['content'])
                        reviews.append(review)
                        new_found += 1

            total_now = len(reviews)
            logger.info(f"点击 {click_idx} 次后，共获取 {total_now} 条评论（本批新增 {new_found} 条）")

            if total_now == last_review_count:
                no_increase_count += 1
                if no_increase_count >= 2:
                    logger.info("评论数量不再增加，停止加载")
                    break
            else:
                no_increase_count = 0
                last_review_count = total_now

            more_btn = None
            try:
                more_btn = wait.until(EC.element_to_be_clickable((By.ID, "_j_view_more_comments")))
            except TimeoutException:
                pass

            if not more_btn:
                try:
                    more_btn = self.driver.find_element(By.CSS_SELECTOR, "a#_j_view_more_comments")
                except NoSuchElementException:
                    pass

            if more_btn:
                self.driver.execute_script("arguments[0].scrollIntoView(true);", more_btn)
                time.sleep(0.5)
                self.driver.execute_script("arguments[0].click();", more_btn)
                time.sleep(2.5)
            else:
                logger.info("未找到“查看更多”按钮，可能已无更多")
                break

        if self.driver:
            self.driver.quit()
            self.driver = None

        logger.info(f"产品 {product_id} 最终共获取 {len(reviews)} 条评论")
        return reviews

    def _parse_review_item_from_soup(self, item, product_id: str) -> Optional[Dict]:
        """解析单条评论，仅保留必要字段：platform, product_id, user, content, time"""
        try:
            # 用户名
            user_elem = item.select_one('.user, .username, .name, .author')
            if not user_elem:
                user_elem = item.select_one('.user a')
            user = user_elem.get_text(strip=True) if user_elem else '匿名用户'
            user = re.sub(r'发表于|：', '', user).strip()

            # 日期
            date_elem = item.select_one('.date, .time, .pub-time')
            date_str = date_elem.get_text(strip=True) if date_elem else ''
            date_match = re.search(r'(\d{4}-\d{2}-\d{2})', date_str)
            if not date_match:
                date_match = re.search(r'(\d{4}年\d{1,2}月\d{1,2}日)', date_str)
                if date_match:
                    date_str = date_match.group(1).replace('年', '-').replace('月', '-').replace('日', '')
                else:
                    date_str = ''

            # 内容
            content_elem = item.select_one('.comment-txt, .desc, .review-content, .comment-content')
            if content_elem:
                content = content_elem.get_text(strip=True)
            else:
                content = item.get_text(strip=True)
                if user and user in content:
                    content = content.replace(user, '', 1)
                if date_str and date_str in content:
                    content = content.split(date_str, 1)[-1]

            content = re.sub(r'(有用\(\d+\)|回复$|支持\(\d+\)|反对\(\d+\)|收起|展开|全部评论[:：]?)', '', content).strip()
            if not content or len(content) < 5:
                return None

            return {
                'platform': 'ZOL',
                'product_id': product_id,
                'user': user[:50],
                'content': content[:500],
                'time': date_str,

            }
        except Exception as e:
            logger.warning(f"解析评论失败: {e}")
            return None


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    scraper = ZOLScraper(headless=True)
    reviews = scraper.get_product_reviews("1993206", max_pages=80)
    print(f"共获取 {len(reviews)} 条评论")
    for r in reviews[:5]:
        print(f"{r['user']}: {r['content'][:60]}... ({r['time']})")
