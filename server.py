#!/usr/bin/env python3

import html
import json
import os
import re
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote_plus, urljoin, urlparse
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "4173"))
OPENAI_URL = "https://api.openai.com/v1/responses"


def normalize_whitespace(text):
    return re.sub(r"\s+", " ", text or "").strip()


def count_words(text):
    return len(re.findall(r"\b[\w'-]+\b", text or ""))


def hostname_for(url):
    return (urlparse(url).hostname or "").lower().replace("www.", "")


def is_internal_link(base_host, href):
    parsed = urlparse(href)
    target_host = (parsed.hostname or "").lower().replace("www.", "")
    if not target_host:
        return True
    return target_host == base_host or target_host.endswith(f".{base_host}")


def extract_headings_from_html(html_text):
    scrubbed = re.sub(r"<(script|style|noscript)\b[^>]*>.*?</\1>", " ", html_text or "", flags=re.I | re.S)
    headings = []

    semantic_pattern = re.compile(r"<h([1-6])\b[^>]*>(.*?)</h\1>", re.I | re.S)
    aria_pattern = re.compile(
        r"<([a-z0-9:_-]+)\b[^>]*\brole\s*=\s*['\"]heading['\"][^>]*\baria-level\s*=\s*['\"]?([1-6])['\"]?[^>]*>(.*?)</\1>",
        re.I | re.S,
    )
    heuristic_pattern = re.compile(
        r"<(button|summary|div|span|p)\b[^>]*(?:class|id)\s*=\s*['\"][^'\"]*(?:heading|title|headline|accordion|toggle)[^'\"]*['\"][^>]*>(.*?)</\1>",
        re.I | re.S,
    )

    for level, inner_html in semantic_pattern.findall(scrubbed):
        text = normalize_whitespace(html.unescape(re.sub(r"<[^>]+>", " ", inner_html)))
        if text:
            headings.append({"level": int(level), "text": text, "source": "semantic"})

    for _, level, inner_html in aria_pattern.findall(scrubbed):
        text = normalize_whitespace(html.unescape(re.sub(r"<[^>]+>", " ", inner_html)))
        if text:
            headings.append({"level": int(level), "text": text, "source": "aria"})

    if headings:
        return headings

    for _, inner_html in heuristic_pattern.findall(scrubbed):
        text = normalize_whitespace(html.unescape(re.sub(r"<[^>]+>", " ", inner_html)))
        if text and 2 <= len(text.split()) <= 18:
            headings.append({"level": 3, "text": text, "source": "heuristic"})

    return headings


class PageAuditParser(HTMLParser):
    def __init__(self, page_url):
        super().__init__(convert_charrefs=True)
        self.page_url = page_url
        self.base_host = hostname_for(page_url)
        self.title_parts = []
        self.in_title = False
        self.skip_depth = 0
        self.current_heading = None
        self.current_heading_parts = []
        self.h1s = []
        self.h2s = []
        self.headings = []
        self.meta_description = ""
        self.meta_robots = ""
        self.canonical = ""
        self.lang = ""
        self.has_open_graph = False
        self.has_structured_data = False
        self.body_chunks = []
        self.image_count = 0
        self.images_with_alt = 0
        self.internal_links = 0
        self.external_links = 0

    def handle_starttag(self, tag, attrs):
        attr_map = {name.lower(): value for name, value in attrs if name}
        tag = tag.lower()

        if tag == "html":
            self.lang = normalize_whitespace(attr_map.get("lang", ""))
        elif tag == "title":
            self.in_title = True
        elif tag in {"script", "style", "noscript"}:
            self.skip_depth += 1
            if tag == "script" and "ld+json" in (attr_map.get("type", "").lower()):
                self.has_structured_data = True
        elif tag == "meta":
            name = attr_map.get("name", "").lower()
            prop = attr_map.get("property", "").lower()
            content = normalize_whitespace(attr_map.get("content", ""))
            if name == "description":
                self.meta_description = content
            elif name == "robots":
                self.meta_robots = content
            if prop.startswith("og:") and content:
                self.has_open_graph = True
        elif tag == "link":
            rel = attr_map.get("rel", "").lower()
            href = normalize_whitespace(attr_map.get("href", ""))
            if "canonical" in rel and href:
                self.canonical = urljoin(self.page_url, href)
        elif tag == "img":
            self.image_count += 1
            if normalize_whitespace(attr_map.get("alt", "")):
                self.images_with_alt += 1
        elif tag == "a":
            href = normalize_whitespace(attr_map.get("href", ""))
            if href and not href.startswith(("#", "javascript:", "mailto:", "tel:")):
                absolute = urljoin(self.page_url, href)
                if is_internal_link(self.base_host, absolute):
                    self.internal_links += 1
                else:
                    self.external_links += 1
        elif re.fullmatch(r"h[1-6]", tag):
            self.current_heading = tag
            self.current_heading_parts = []

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag == "title":
            self.in_title = False
        elif tag in {"script", "style", "noscript"} and self.skip_depth:
            self.skip_depth -= 1
        elif re.fullmatch(r"h[1-6]", tag) and self.current_heading == tag:
            heading = normalize_whitespace(" ".join(self.current_heading_parts))
            if heading:
                self.headings.append({"level": int(tag[1]), "text": heading, "source": "semantic"})
                if tag == "h1":
                    self.h1s.append(heading)
                elif tag == "h2":
                    self.h2s.append(heading)
            self.current_heading = None
            self.current_heading_parts = []

    def handle_data(self, data):
        text = normalize_whitespace(data)
        if not text:
            return
        if self.in_title:
            self.title_parts.append(text)
            return
        if self.skip_depth:
            return
        if self.current_heading:
            self.current_heading_parts.append(text)
        self.body_chunks.append(text)


def build_page_audit(url, keyword, html_text):
    parser = PageAuditParser(url)
    parser.feed(html_text)

    if not parser.headings:
        parser.headings = extract_headings_from_html(html_text)
        parser.h1s = [item["text"] for item in parser.headings if item["level"] == 1]
        parser.h2s = [item["text"] for item in parser.headings if item["level"] == 2]

    title = normalize_whitespace(" ".join(parser.title_parts))
    body_text = normalize_whitespace(" ".join(parser.body_chunks))
    word_count = count_words(body_text)
    target_keyword = normalize_whitespace(keyword)
    keyword_lower = target_keyword.lower()

    title_lower = title.lower()
    description_lower = parser.meta_description.lower()
    first_h1 = parser.h1s[0] if parser.h1s else ""

    noindex = "noindex" in parser.meta_robots.lower()
    keyword_in_title = bool(keyword_lower and keyword_lower in title_lower)
    keyword_in_description = bool(keyword_lower and keyword_lower in description_lower)
    keyword_in_h1 = bool(keyword_lower and keyword_lower in first_h1.lower())

    score = 100
    if not title:
        score -= 18
    elif len(title) < 30 or len(title) > 60:
        score -= 8
    if target_keyword and not keyword_in_title:
        score -= 8

    if not parser.meta_description:
        score -= 12
    elif len(parser.meta_description) < 120 or len(parser.meta_description) > 160:
        score -= 5
    if target_keyword and not keyword_in_description:
        score -= 4

    if not parser.h1s:
        score -= 15
    elif len(parser.h1s) > 1:
        score -= 8
    if target_keyword and not keyword_in_h1:
        score -= 6

    if word_count < 250:
        score -= 16
    elif word_count < 600:
        score -= 7

    if not parser.canonical:
        score -= 6
    if noindex:
        score -= 20
    if parser.image_count and parser.images_with_alt < parser.image_count:
        score -= min(10, (parser.image_count - parser.images_with_alt) * 2)
    if parser.internal_links < 3:
        score -= 6
    if not parser.lang:
        score -= 4
    if not parser.has_open_graph:
        score -= 3
    if not parser.has_structured_data:
        score -= 3

    score = max(0, min(100, score))

    audit = {
        "finalUrl": url,
        "targetKeyword": target_keyword,
        "score": score,
        "title": title,
        "titleLength": len(title),
        "metaDescription": parser.meta_description,
        "metaDescriptionLength": len(parser.meta_description),
        "metaRobots": parser.meta_robots,
        "canonical": parser.canonical,
        "lang": parser.lang,
        "wordCount": word_count,
        "h1Count": len(parser.h1s),
        "h1s": parser.h1s,
        "h2Count": len(parser.h2s),
        "headingTree": parser.headings,
        "headingTreeSource": parser.headings[0]["source"] if parser.headings else "none",
        "imageCount": parser.image_count,
        "imagesWithAlt": parser.images_with_alt,
        "internalLinkCount": parser.internal_links,
        "externalLinkCount": parser.external_links,
        "hasOpenGraph": parser.has_open_graph,
        "hasStructuredData": parser.has_structured_data,
        "noindex": noindex,
        "keywordInTitle": keyword_in_title,
        "keywordInDescription": keyword_in_description,
        "keywordInH1": keyword_in_h1,
    }
    audit["recommendations"] = generate_page_recommendations(audit)
    return audit


def generate_page_recommendations(audit):
    recommendations = []

    if not audit["title"]:
        recommendations.append(
            {
                "category": "Title tag",
                "title": "Add a descriptive title tag",
                "detail": "The page is missing a title tag, which weakens topical relevance and click-through potential."
            }
        )
    elif audit["titleLength"] < 30 or audit["titleLength"] > 60:
        recommendations.append(
            {
                "category": "Title tag",
                "title": "Tighten the title length",
                "detail": f"The current title is {audit['titleLength']} characters. Aim for a clear, primary-topic title around 30 to 60 characters."
            }
        )

    if audit["targetKeyword"] and not audit["keywordInTitle"]:
        recommendations.append(
            {
                "category": "Keyword targeting",
                "title": "Work the target keyword into the title",
                "detail": "The supplied target keyword does not appear in the title tag, so the page may be undersignaling its primary topic."
            }
        )

    if not audit["metaDescription"]:
        recommendations.append(
            {
                "category": "Meta description",
                "title": "Write a meta description",
                "detail": "The page has no meta description. Add a concise summary that reinforces topic relevance and improves snippet quality."
            }
        )
    elif audit["metaDescriptionLength"] < 120 or audit["metaDescriptionLength"] > 160:
        recommendations.append(
            {
                "category": "Meta description",
                "title": "Refine the meta description length",
                "detail": f"The description is {audit['metaDescriptionLength']} characters. A tighter summary around 120 to 160 characters is usually easier to surface cleanly."
            }
        )

    if audit["noindex"]:
        recommendations.append(
            {
                "category": "Indexability",
                "title": "Review the noindex directive",
                "detail": "The page contains a noindex instruction. If this page should rank, remove that directive before making other on-page changes."
            }
        )
    elif not audit["canonical"]:
        recommendations.append(
            {
                "category": "Canonicalization",
                "title": "Add a canonical URL",
                "detail": "No canonical tag was detected. Adding one helps clarify the preferred version of the page."
            }
        )

    if audit["h1Count"] == 0:
        recommendations.append(
            {
                "category": "Headings",
                "title": "Add a clear H1 heading",
                "detail": "The page has no H1, which makes the primary topic less explicit for both users and search engines."
            }
        )
    elif audit["h1Count"] > 1:
        recommendations.append(
            {
                "category": "Headings",
                "title": "Consolidate to one primary H1",
                "detail": "Multiple H1s were found. A single primary H1 usually gives the page a clearer topical focus."
            }
        )
    elif audit["targetKeyword"] and not audit["keywordInH1"]:
        recommendations.append(
            {
                "category": "Headings",
                "title": "Align the H1 more closely with the target keyword",
                "detail": "The target keyword does not appear in the H1. A closer match can make the page's intent easier to understand."
            }
        )

    if audit["wordCount"] < 250:
        recommendations.append(
            {
                "category": "Content depth",
                "title": "Expand the page with more substantive copy",
                "detail": f"The page has about {audit['wordCount']} words. It likely needs more unique, helpful information to fully cover the topic."
            }
        )
    elif audit["wordCount"] < 600:
        recommendations.append(
            {
                "category": "Content depth",
                "title": "Strengthen topical coverage",
                "detail": f"The page has about {audit['wordCount']} words. Consider adding clearer subtopics, supporting examples, or FAQ-style sections."
            }
        )

    missing_alt = audit["imageCount"] - audit["imagesWithAlt"]
    if audit["imageCount"] and missing_alt > 0:
        recommendations.append(
            {
                "category": "Images",
                "title": "Improve image alt text coverage",
                "detail": f"{missing_alt} of {audit['imageCount']} images are missing alt text. Fill those in where the images add meaning to the page."
            }
        )

    if audit["internalLinkCount"] < 3:
        recommendations.append(
            {
                "category": "Internal linking",
                "title": "Add stronger internal linking",
                "detail": "The page has limited internal links. Linking to closely related pages can strengthen topical context and site architecture."
            }
        )

    if not audit["lang"]:
        recommendations.append(
            {
                "category": "HTML signals",
                "title": "Declare the page language",
                "detail": "No lang attribute was detected on the HTML tag. Adding it helps clarify language targeting."
            }
        )

    if not audit["hasStructuredData"]:
        recommendations.append(
            {
                "category": "Structured data",
                "title": "Consider schema markup where it fits",
                "detail": "No structured data was detected. Relevant schema can make the page easier to interpret for certain search features."
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "category": "Overall",
                "title": "On-page foundations look solid",
                "detail": "The page has the main on-page SEO elements in place. The next gains likely come from sharpening copy quality and search intent alignment."
            }
        )

    return recommendations[:8]


def strip_tags(text):
    return re.sub(r"<[^>]+>", "", text)


def parse_duckduckgo_results(html_text):
    pattern = re.compile(
        r'<a[^>]*class="result__a"[^>]*href="(?P<url>[^"]+)"[^>]*>(?P<title>.*?)</a>(?P<rest>.*?)(?=<a[^>]*class="result__a"|$)',
        re.S,
    )
    snippet_pattern = re.compile(r'<a[^>]*class="result__snippet"[^>]*>(?P<snippet>.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(?P<divsnippet>.*?)</div>', re.S)

    results = []
    for match in pattern.finditer(html_text):
        title = html.unescape(strip_tags(match.group("title"))).strip()
        url = html.unescape(match.group("url")).strip()
        rest = match.group("rest")
        snippet_match = snippet_pattern.search(rest)
        snippet = ""
        if snippet_match:
            snippet = html.unescape(strip_tags(snippet_match.group("snippet") or snippet_match.group("divsnippet") or "")).strip()

        if title and url:
            results.append({"title": title, "url": url, "snippet": snippet})

        if len(results) >= 8:
            break

    return results


class AEOTrackerHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/serp":
            self._handle_serp(parsed.query)
            return
        super().do_GET()

    def do_POST(self):
        if self.path == "/api/page-audit":
            self._handle_page_audit()
            return

        if self.path != "/api/generate":
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return

        content_length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_length)

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON payload."}, HTTPStatus.BAD_REQUEST)
            return

        api_key = os.environ.get("OPENAI_API_KEY") or payload.get("apiKey", "").strip()
        if not api_key:
            self._send_json(
                {"error": "Missing OpenAI API key. Set OPENAI_API_KEY on the server or provide one in the app."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        request_body = payload.get("requestBody")
        if not isinstance(request_body, dict):
            self._send_json({"error": "Missing request body for OpenAI."}, HTTPStatus.BAD_REQUEST)
            return

        req = Request(
            OPENAI_URL,
            data=json.dumps(request_body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )

        try:
            with urlopen(req, timeout=90) as response:
                response_body = response.read().decode("utf-8")
                self._send_raw_json(response_body, HTTPStatus.OK)
        except HTTPError as error:
            body = error.read().decode("utf-8") if error.fp else ""
            self._send_raw_json(
                body or json.dumps({"error": f"OpenAI request failed with status {error.code}."}),
                HTTPStatus(error.code),
            )
        except URLError as error:
            self._send_json({"error": f"Network error talking to OpenAI: {error.reason}"}, HTTPStatus.BAD_GATEWAY)

    def _handle_page_audit(self):
        content_length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_length)

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            self._send_json({"error": "Invalid JSON payload."}, HTTPStatus.BAD_REQUEST)
            return

        raw_url = normalize_whitespace(payload.get("url", ""))
        keyword = normalize_whitespace(payload.get("keyword", ""))
        if not raw_url:
            self._send_json({"error": "Missing page URL."}, HTTPStatus.BAD_REQUEST)
            return

        parsed = urlparse(raw_url if "://" in raw_url else f"https://{raw_url}")
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            self._send_json({"error": "Enter a valid http or https URL."}, HTTPStatus.BAD_REQUEST)
            return

        request_url = parsed.geturl()
        req = Request(
            request_url,
            headers={
                "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) RankQuest/1.0",
                "Accept-Language": "en-US,en;q=0.9",
            },
        )

        try:
            with urlopen(req, timeout=30) as response:
                final_url = response.geturl()
                page = response.read().decode("utf-8", errors="replace")
        except HTTPError as error:
            self._send_json(
                {"error": f"Page fetch failed with status {error.code}."},
                HTTPStatus.BAD_GATEWAY,
            )
            return
        except URLError as error:
            self._send_json({"error": f"Page fetch failed: {error.reason}"}, HTTPStatus.BAD_GATEWAY)
            return

        audit = build_page_audit(final_url, keyword, page)
        self._send_json(audit)

    def _handle_serp(self, query_string):
        params = parse_qs(query_string)
        query = (params.get("q", [""])[0] or "").strip()

        if not query:
            self._send_json({"error": "Missing query parameter q."}, HTTPStatus.BAD_REQUEST)
            return

        serp_url = f"https://html.duckduckgo.com/html/?q={quote_plus(query)}"
        req = Request(
            serp_url,
            headers={
                "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) RankQuest/1.0",
            },
        )

        try:
            with urlopen(req, timeout=30) as response:
                page = response.read().decode("utf-8", errors="replace")
        except URLError as error:
            self._send_json({"error": f"SERP fetch failed: {error.reason}"}, HTTPStatus.BAD_GATEWAY)
            return

        results = parse_duckduckgo_results(page)
        self._send_json({"query": query, "results": results})

    def _send_json(self, body, status=HTTPStatus.OK):
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _send_raw_json(self, body, status=HTTPStatus.OK):
        encoded = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


def main():
    server = ThreadingHTTPServer((HOST, PORT), AEOTrackerHandler)
    print(f"On-Page SEO Auditor server running at http://{HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
