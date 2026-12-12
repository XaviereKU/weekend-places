"""data/places.json 검사.

- 모든 장소에 region·name·desc 가 비어 있지 않은 글자로 있는지
- region 이 regions 목록에 있는지
- indoor 가 true 나 false 인지
- image 가 실제로 이미지로 열리는지
  (http(s) 주소는 내려받아 응답 코드와 Content-Type 확인, 폴더 경로는 파일이 있는지 확인)

사용: python scripts/check_places.py [data/places.json]
문제가 있으면 목록을 출력하고 종료 코드 1 로 끝난다.
GitHub Actions 안에서는 문제를 PR 화면의 주석(annotation)과 작업 요약으로도 남긴다.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
USER_AGENT = "weekend-places-data-check/1.0 (+https://github.com/XaviereKU/weekend-places)"
IMAGE_EXTS = {".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif"}
REQUIRED_TEXT = ("region", "name", "desc")
IN_ACTIONS = os.environ.get("GITHUB_ACTIONS") == "true"


def check_remote_image(url):
    """주소를 열어 이미지인지 확인한다. 문제가 없으면 None, 있으면 이유를 돌려준다."""
    last = None
    for attempt in range(4):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                ctype = res.headers.get("Content-Type", "")
                res.read(1024)
                if not ctype.startswith("image/"):
                    return f"이미지가 아님 (Content-Type: {ctype or '없음'})"
                return None
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504):  # 잠깐 막히거나 서버 오류: 기다렸다 다시
                last = f"HTTP {e.code}"
                wait = int(e.headers.get("Retry-After") or 0) or 2 ** attempt * 3
                time.sleep(min(wait, 30))
                continue
            return f"열리지 않음 (HTTP {e.code})"
        except (urllib.error.URLError, TimeoutError) as e:
            last = f"연결 실패 ({getattr(e, 'reason', e)})"
            time.sleep(2 ** attempt * 3)
    return f"열리지 않음 ({last}, 4번 시도)"


def check_local_image(path_text):
    path = ROOT / path_text
    if path.suffix.lower() not in IMAGE_EXTS:
        return f"이미지 파일 확장자가 아님 ({path.suffix or '없음'})"
    if not path.is_file():
        return f"파일이 없음 ({path_text})"
    if path.suffix.lower() == ".svg" and "<svg" not in path.read_text(encoding="utf-8", errors="replace")[:2000]:
        return "SVG 파일 내용이 아님"
    return None


def main():
    data_path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "places.json"
    problems = []  # (장소 표시, 내용)

    try:
        data = json.loads(data_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        problems.append(("파일", f"{data_path} 를 읽을 수 없음: {e}"))
        data = {}

    regions = data.get("regions")
    places = data.get("places")
    if not isinstance(regions, list) or not regions:
        problems.append(("파일", "regions 가 비어 있거나 목록이 아님"))
        regions = []
    if not isinstance(places, list):
        problems.append(("파일", "places 가 목록이 아님"))
        places = []

    checked_images = 0
    for i, place in enumerate(places, start=1):
        if not isinstance(place, dict):
            problems.append((f"{i}번째 장소", "객체가 아님"))
            continue
        label = f"{i}번째 장소 '{place.get('name', '?')}'"

        for key in REQUIRED_TEXT:
            value = place.get(key)
            if not isinstance(value, str) or not value.strip():
                problems.append((label, f"{key} 가 없거나 비어 있음"))
        if isinstance(place.get("region"), str) and regions and place["region"] not in regions:
            problems.append((label, f"region '{place['region']}' 이 regions 목록에 없음"))

        if "indoor" not in place:
            problems.append((label, "indoor 가 없음"))
        elif not isinstance(place["indoor"], bool):
            problems.append((label, f"indoor 가 true/false 가 아님 ({json.dumps(place['indoor'], ensure_ascii=False)})"))

        image = place.get("image")
        if not isinstance(image, str) or not image.strip():
            problems.append((label, "image 가 없거나 비어 있음"))
        else:
            if image.startswith(("http://", "https://")):
                reason = check_remote_image(image)
                time.sleep(0.5)  # 이미지 서버에 한꺼번에 몰리지 않게
            else:
                reason = check_local_image(image)
            checked_images += 1
            if reason:
                problems.append((label, f"image {reason}: {image}"))

    print(f"장소 {len(places)}곳, 이미지 {checked_images}개 검사")
    if problems:
        print(f"\n문제 {len(problems)}건:")
        for where, what in problems:
            print(f"- {where}: {what}")
            if IN_ACTIONS:
                print(f"::error file=data/places.json,title=장소 데이터 검사 실패::{where}: {what}")
    else:
        print("문제 없음")

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(f"## 장소 데이터 검사\n\n장소 {len(places)}곳, 이미지 {checked_images}개 검사\n\n")
            if problems:
                f.write(f"**문제 {len(problems)}건**\n\n| 장소 | 문제 |\n|---|---|\n")
                for where, what in problems:
                    f.write(f"| {where} | {what.replace('|', '%7C')} |\n")
            else:
                f.write("문제 없음 ✅\n")

    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
