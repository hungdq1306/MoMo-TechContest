#!/usr/bin/env python3
"""One allowlisted live acquisition attempt; prints metadata, never image base64."""
import argparse
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "apps/api"

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    args = parser.parse_args()
    code = """
import json, sys
from urllib.parse import urlsplit, urlunsplit
from app.config import get_settings
from app.schemas.ingestion import ProductUrlRequest
from app.services.product_url import acquire_product
url = json.loads(sys.stdin.read())
res = acquire_product(ProductUrlRequest(url=url), 'url_live_probe', get_settings())
data = res.model_dump(mode='json', exclude={'analysis_input', 'sources', 'field_evidence'})
p = urlsplit(data['original_url'])
data['original_url'] = urlunsplit((p.scheme,p.hostname or '',p.path,'',''))
print(json.dumps(data,ensure_ascii=True,indent=2))
sys.exit(0 if res.status in ('ready_for_confirmation','partial') and res.product_name else 2)
"""
    python = API / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    command = [str(python), "-c", code] if python.is_file() else ["uv", "run", "--directory", str(API), "python", "-c", code]
    try:
        result = subprocess.run(command, input=json.dumps(args.url), text=True, cwd=API, timeout=30)
        raise SystemExit(result.returncode)
    except subprocess.TimeoutExpired:
        print('LIVE_ACQUISITION_BLOCKED: process exceeded 30 seconds')
        raise SystemExit(2)
